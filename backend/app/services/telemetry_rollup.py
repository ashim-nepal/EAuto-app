"""Tiered telemetry rollup + automatic pruning (Atmos storage policy).

Storage ladder (finest tier is deleted as soon as the next tier is kept):

  raw telemetry   1 record per device per 15s (throttled at ingest)
    -> telemetry_10min   average per 10 minutes   (raw rows then deleted)
    -> telemetry_hourly  average per hour         (10-min rows then deleted)
    -> telemetry_6hourly average per 6 hours      (hourly rows then deleted;
                                                   4 records/day kept long-term)

Only complete buckets roll up (plus the in-progress bucket when
include_current=True). Every step is idempotent: re-running recomputes the
same buckets and deletes nothing extra.
"""

from datetime import datetime, timedelta, timezone

from app.core.logging import get_logger
from app.core.security import now_utc
from app.modules.atmos import hour_start, hourly_id, numeric_field

log = get_logger("eauto.rollup")

TENMIN = "telemetry_10min"
HOURLY = "telemetry_hourly"
SIXHOURLY = "telemetry_6hourly"


def bucket10_start(moment: datetime) -> datetime:
    moment = moment.astimezone(timezone.utc) if moment.tzinfo else moment.replace(tzinfo=timezone.utc)
    return moment.replace(minute=(moment.minute // 10) * 10, second=0, microsecond=0)


def block6_start(moment: datetime) -> datetime:
    start = hour_start(moment)
    return start.replace(hour=(start.hour // 6) * 6)


def tenmin_id(device_id: str, start: datetime) -> str:
    return f"{device_id}:{start.astimezone(timezone.utc):%Y%m%dT%H%M}"


def sixhourly_id(device_id: str, start: datetime) -> str:
    return f"{device_id}:{start.astimezone(timezone.utc):%Y%m%dT%H}"


def _stats(values: list[float]) -> dict | None:
    if not values:
        return None
    return {
        "avg": round(sum(values) / len(values), 4),
        "min": min(values),
        "max": max(values),
        "last": values[-1],
        "count": len(values),
    }


def _weighted_stats(children: list[dict], field: str) -> dict | None:
    """Combine child avg/min/max/count stats into one weighted stat dict."""
    parts = [c.get(field) for c in children if c.get(field)]
    if not parts:
        return None
    total_count = sum(p["count"] for p in parts)
    if not total_count:
        return None
    avg = round(sum(p["avg"] * p["count"] for p in parts) / total_count, 4)
    last_child = parts[-1]
    return {
        "avg": avg,
        "min": min(p["min"] for p in parts),
        "max": max(p["max"] for p in parts),
        "last": last_child["last"],
        "count": total_count,
    }


async def _upsert(store, coll: str, doc: dict) -> None:
    if await store.get(coll, doc["id"]):
        await store.update(coll, doc["id"], doc)
    else:
        await store.insert(coll, doc)


def _raw_values(rows: list[dict]):
    temps = [v for r in rows if (v := numeric_field(r.get("payload") or {}, "temperature_c", "temperature")) is not None]
    hums = [v for r in rows if (v := numeric_field(r.get("payload") or {}, "relative_humidity_pct", "humidity")) is not None]
    errors = sum(1 for r in rows if (r.get("payload") or {}).get("sensor_ok") is False or r.get("sensor_ok") is False)
    return temps, hums, errors


async def rollup_tenmin(store, project_id: str, device_id: str, start: datetime, *, now: datetime) -> dict | None:
    end = start + timedelta(minutes=10)
    rows = await store.find("telemetry", {"project_id": project_id, "device_id": device_id})
    in_bucket = sorted((r for r in rows if start <= r["received_at"] < end), key=lambda r: r["received_at"])
    if not in_bucket:
        return None
    temps, hums, errors = _raw_values(in_bucket)
    doc = {
        "id": tenmin_id(device_id, start),
        "project_id": project_id,
        "device_id": device_id,
        "bucket_start": start,
        "temperature_c": _stats(temps),
        "relative_humidity_pct": _stats(hums),
        "sensor_error_count": errors,
        "samples": len(in_bucket),
        "first_at": in_bucket[0]["received_at"],
        "last_at": in_bucket[-1]["received_at"],
        "rolled_at": now,
    }
    await _upsert(store, TENMIN, doc)
    deleted = 0
    for row in in_bucket:
        if await store.delete("telemetry", row["id"]):
            deleted += 1
    # device_states mirror the raw readings; prune the rolled bucket too so
    # state history stays bounded to the current bucket (latest-state reads
    # only ever need the newest row).
    states_deleted = 0
    for st in await store.find("device_states", {"device_id": device_id, "project_id": project_id}):
        if start <= st["received_at"] < end:
            if await store.delete("device_states", st["id"]):
                states_deleted += 1
    return {"tenmin_id": doc["id"], "samples": len(in_bucket), "raw_deleted": deleted, "states_deleted": states_deleted}


async def rollup_hour(store, project_id: str, device_id: str, start: datetime, *, now: datetime) -> dict | None:
    end = start + timedelta(hours=1)
    children = await store.find(TENMIN, {"project_id": project_id, "device_id": device_id})
    in_hour = sorted((c for c in children if start <= c["bucket_start"] < end), key=lambda c: c["bucket_start"])
    if not in_hour:
        return None
    doc = {
        "id": hourly_id(device_id, start),
        "project_id": project_id,
        "device_id": device_id,
        "hour_start": start,
        "temperature_c": _weighted_stats(in_hour, "temperature_c"),
        "relative_humidity_pct": _weighted_stats(in_hour, "relative_humidity_pct"),
        "sensor_error_count": sum(c.get("sensor_error_count") or 0 for c in in_hour),
        "samples": sum(c.get("samples") or 0 for c in in_hour),
        "first_at": in_hour[0].get("first_at"),
        "last_at": in_hour[-1].get("last_at"),
        "rolled_at": now,
    }
    await _upsert(store, HOURLY, doc)
    deleted = 0
    for child in in_hour:
        if await store.delete(TENMIN, child["id"]):
            deleted += 1
    return {"hourly_id": doc["id"], "samples": doc["samples"], "tenmin_deleted": deleted}


async def rollup_sixhourly(store, project_id: str, device_id: str, start: datetime, *, now: datetime) -> dict | None:
    end = start + timedelta(hours=6)
    children = await store.find(HOURLY, {"project_id": project_id, "device_id": device_id})
    in_block = sorted((c for c in children if start <= c["hour_start"] < end), key=lambda c: c["hour_start"])
    if not in_block:
        return None
    doc = {
        "id": sixhourly_id(device_id, start),
        "project_id": project_id,
        "device_id": device_id,
        "block_start": start,
        "temperature_c": _weighted_stats(in_block, "temperature_c"),
        "relative_humidity_pct": _weighted_stats(in_block, "relative_humidity_pct"),
        "sensor_error_count": sum(c.get("sensor_error_count") or 0 for c in in_block),
        "samples": sum(c.get("samples") or 0 for c in in_block),
        "first_at": in_block[0].get("first_at"),
        "last_at": in_block[-1].get("last_at"),
        "rolled_at": now,
    }
    await _upsert(store, SIXHOURLY, doc)
    deleted = 0
    for child in in_block:
        if await store.delete(HOURLY, child["id"]):
            deleted += 1
    return {"sixhourly_id": doc["id"], "samples": doc["samples"], "hourly_deleted": deleted}


async def run_rollups(store, *, now: datetime | None = None, retention_hours: float = 24.0, project_id: str | None = None, device_id: str | None = None, include_current: bool = False) -> dict:
    """Run the ladder: 15s raw -> 10min -> hourly -> 6-hourly.

    retention_hours is accepted for backward compatibility (worker pass-through);
    pruning is now driven by tier completion, not age.
    """
    now = now or now_utc()
    filt: dict = {}
    if project_id:
        filt["project_id"] = project_id
    if device_id:
        filt["device_id"] = device_id

    # Tier 1: complete 10-minute buckets from raw telemetry.
    current10 = bucket10_start(now)
    tenmin_groups: set[tuple[str, str, datetime]] = set()
    for row in await store.find("telemetry", filt):
        start = bucket10_start(row["received_at"])
        if start < current10 or (include_current and start == current10):
            tenmin_groups.add((row["project_id"], row["device_id"], start))
    tenmin_records = []
    raw_deleted = 0
    for pid, did, start in sorted(tenmin_groups):
        result = await rollup_tenmin(store, pid, did, start, now=now)
        if result:
            tenmin_records.append(result)
            raw_deleted += result["raw_deleted"]

    # Tier 2: complete hours from 10-minute records.
    current_hour = hour_start(now)
    hour_groups: set[tuple[str, str, datetime]] = set()
    for child in await store.find(TENMIN, filt):
        start = hour_start(child["bucket_start"])
        if start < current_hour or (include_current and start == current_hour):
            hour_groups.add((child["project_id"], child["device_id"], start))
    hourly_records = []
    tenmin_deleted = 0
    for pid, did, start in sorted(hour_groups):
        result = await rollup_hour(store, pid, did, start, now=now)
        if result:
            hourly_records.append(result)
            tenmin_deleted += result["tenmin_deleted"]

    # Tier 3: complete 6-hour blocks from hourly records (4 records/day kept).
    current_block = block6_start(now)
    block_groups: set[tuple[str, str, datetime]] = set()
    for child in await store.find(HOURLY, filt):
        start = block6_start(child["hour_start"])
        if start < current_block or (include_current and start == current_block):
            block_groups.add((child["project_id"], child["device_id"], start))
    sixhourly_records = []
    hourly_deleted = 0
    for pid, did, start in sorted(block_groups):
        result = await rollup_sixhourly(store, pid, did, start, now=now)
        if result:
            sixhourly_records.append(result)
            hourly_deleted += result["hourly_deleted"]

    log.info(
        "rollup ladder complete: %d tenmin (%d raw deleted), %d hourly (%d tenmin deleted), %d sixhourly (%d hourly deleted)",
        len(tenmin_records), raw_deleted, len(hourly_records), tenmin_deleted, len(sixhourly_records), hourly_deleted,
    )
    return {
        "tenmin_rolled": len(tenmin_records),
        "hourly_rolled": len(hourly_records),
        "hours_rolled": len(hourly_records),
        "sixhourly_rolled": len(sixhourly_records),
        "raw_deleted": raw_deleted,
        "tenmin_deleted": tenmin_deleted,
        "hourly_deleted": hourly_deleted,
        "tenmin_records": tenmin_records,
        "hourly_records": hourly_records,
        "sixhourly_records": sixhourly_records,
        "ran_at": now.isoformat(),
    }

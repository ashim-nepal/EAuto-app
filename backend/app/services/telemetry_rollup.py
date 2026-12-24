"""Hourly telemetry rollup + raw retention (Atmos storage policy).

Raw readings arrive every ~2.5s from the Arduino. Storage stays small by
design: completed hours are averaged into one `telemetry_hourly` record per
device-hour (avg/min/max/last + count), and raw rows are deleted once they
are older than the retention window (TELEMETRY_RAW_RETENTION_HOURS, default
24h) AND their hour has been rolled up. Hourly summaries are kept
indefinitely for graphs/exports. Idempotent: re-running recomputes the same
hour safely.
"""

from datetime import datetime, timedelta, timezone

from app.core.logging import get_logger
from app.core.security import now_utc
from app.modules.atmos import hour_start, hourly_id, numeric_field

log = get_logger("eauto.rollup")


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


async def rollup_hour(store, project_id: str, device_id: str, start: datetime, *, now: datetime, retention_hours: float) -> dict | None:
    end = start + timedelta(hours=1)
    raw = await store.find("telemetry", {"project_id": project_id, "device_id": device_id})
    in_hour = [r for r in raw if start <= r["received_at"] < end]
    in_hour.sort(key=lambda r: r["received_at"])
    if not in_hour:
        return None
    temps = [v for r in in_hour if (v := numeric_field(r.get("payload") or {}, "temperature_c", "temperature")) is not None]
    hums = [v for r in in_hour if (v := numeric_field(r.get("payload") or {}, "relative_humidity_pct", "humidity")) is not None]
    sensor_errors = sum(1 for r in in_hour if (r.get("payload") or {}).get("sensor_ok") is False or r.get("sensor_ok") is False)
    doc_id = hourly_id(device_id, start)
    doc = {
        "id": doc_id,
        "project_id": project_id,
        "device_id": device_id,
        "hour_start": start,
        "temperature_c": _stats(temps),
        "relative_humidity_pct": _stats(hums),
        "sensor_error_count": sensor_errors,
        "samples": len(in_hour),
        "first_at": in_hour[0]["received_at"],
        "last_at": in_hour[-1]["received_at"],
        "rolled_at": now,
    }
    existing = await store.get("telemetry_hourly", doc_id)
    if existing:
        await store.update("telemetry_hourly", doc_id, doc)
    else:
        await store.insert("telemetry_hourly", doc)
    deleted = 0
    # Raw is deleted only after its hour rolled up AND it aged past retention.
    if end <= now - timedelta(hours=retention_hours):
        for row in in_hour:
            if await store.delete("telemetry", row["id"]):
                deleted += 1
    return {"hourly_id": doc_id, "samples": len(in_hour), "raw_deleted": deleted}


async def run_rollups(store, *, now: datetime | None = None, retention_hours: float = 24.0, project_id: str | None = None, device_id: str | None = None, include_current: bool = False) -> dict:
    now = now or now_utc()
    current_hour = hour_start(now)
    filt: dict = {}
    if project_id:
        filt["project_id"] = project_id
    if device_id:
        filt["device_id"] = device_id
    raw = await store.find("telemetry", filt)
    groups: set[tuple[str, str, datetime]] = set()
    for row in raw:
        start = hour_start(row["received_at"])
        if start < current_hour or (include_current and start == current_hour):
            groups.add((row["project_id"], row["device_id"], start))
    hours = []
    total_deleted = 0
    for pid, did, start in sorted(groups):
        result = await rollup_hour(store, pid, did, start, now=now, retention_hours=retention_hours)
        if result:
            hours.append(result)
            total_deleted += result["raw_deleted"]
    log.info("rollup complete: %d hour(s), %d raw row(s) deleted", len(hours), total_deleted)
    return {"hours_rolled": len(hours), "hourly_records": hours, "raw_deleted": total_deleted, "ran_at": now.isoformat()}

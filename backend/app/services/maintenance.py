"""Device freshness, fault-episode tracking and slim-database retention.

Why this exists: ``devices.status`` used to be set to "online" on the first
reading (and seeded that way) and was never flipped back — an unplugged
station showed ONLINE forever even though no serial/gateway data arrived.
Status is now computed from ``last_seen_at`` on every read, a sweep marks
stale devices offline and opens an "offline" fault episode, and a retention
pass keeps the database small:

Retained (long-term, tiny):
  - fault_events       one document per fault *episode* (warning / critical /
                       sensor_error / offline) with started_at, ended_at and
                       duration_seconds — repeated readings only touch it.
  - telemetry_6hourly  4 aggregate rows/day/device (incl. sensor_error_count).
  - warning/error project_logs (status-transition evidence only).
  - audit_logs         security record (never auto-deleted here).

Deleted once older than data_retention_hours (default 24h):
  - telemetry (raw 15s), telemetry_10min, telemetry_hourly — after rollup
    has averaged them into the next tier.
  - info-severity project_logs (normal/recovery/routine events).
  - resolved alerts, system_events (worker heartbeats).
  - device_states history rows: device_states is now ONE current-state
    document per device (upserted at ingest); retention deletes every
    duplicate except the newest per device.
"""

import uuid
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.security import now_utc
from app.modules import atmos

log = get_logger("eauto.maintenance")

ABNORMAL_STATUSES = {atmos.STATUS_WARNING, atmos.STATUS_CRITICAL, atmos.STATUS_SENSOR_ERROR}


def _as_dt(value) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def live_window_seconds() -> int:
    return int(get_settings().device_live_window_seconds)


def age_seconds(device: dict, now: datetime | None = None) -> float | None:
    last_seen = _as_dt(device.get("last_seen_at"))
    if last_seen is None:
        return None
    return ((now or now_utc()) - last_seen).total_seconds()


def effective_status(device: dict, now: datetime | None = None) -> str:
    """ONLINE only if a reading arrived within the live window, else OFFLINE.

    The stored ``devices.status`` is never trusted on read: it can be stale
    (seeded "online", or "online" from the last ever reading).
    """
    age = age_seconds(device, now)
    if age is None:
        return "offline"
    return "online" if age <= live_window_seconds() else "offline"


def is_live(device: dict, now: datetime | None = None) -> bool:
    return effective_status(device, now) == "online"


def enrich_device(device: dict, now: datetime | None = None) -> dict:
    """Copy of a device doc with the *effective* status + freshness fields."""
    out = dict(device)
    out["status"] = effective_status(device, now)
    out["is_live"] = out["status"] == "online"
    age = age_seconds(device, now)
    out["age_seconds"] = round(age, 1) if age is not None else None
    return out


# ---------------------------------------------------------------- fault episodes

async def _open_faults(store, device_id: str, fault_type: str | None = None) -> list[dict]:
    rows = await store.find("fault_events", {"device_id": device_id})
    return [
        r for r in rows
        if not r.get("ended_at") and (fault_type is None or r.get("fault_type") == fault_type)
    ]


def _reading_fields(payload: dict | None) -> dict:
    payload = payload or {}
    return {
        "temperature_c": atmos.numeric_field(payload, "temperature_c", "temperature"),
        "relative_humidity_pct": atmos.numeric_field(payload, "relative_humidity_pct", "humidity"),
    }


async def start_or_touch_fault(
    store, *, project_id: str, device_id: str, fault_type: str, severity: str,
    message: str, ts: datetime, payload: dict | None = None, started_at: datetime | None = None,
) -> dict:
    """Open an episode for this fault, or touch the existing open one."""
    ts = ts or now_utc()
    started_at = started_at or ts
    readings = _reading_fields(payload)
    open_faults = await _open_faults(store, device_id, fault_type)
    if open_faults:
        doc = open_faults[0]
        patch = {
            "last_seen_at": ts,
            "occurrences": (doc.get("occurrences") or 0) + 1,
            "updated_at": ts,
            **{k: v for k, v in readings.items() if v is not None},
        }
        await store.update("fault_events", doc["id"], patch)
        return {**doc, **patch}
    doc = {
        "id": str(uuid.uuid4()),
        "project_id": project_id,
        "device_id": device_id,
        "fault_type": fault_type,
        "severity": severity,
        "message": message,
        "started_at": started_at,
        "last_seen_at": ts,
        "ended_at": None,
        "duration_seconds": None,
        "occurrences": 1,
        "created_at": ts,
        "updated_at": ts,
        **readings,
    }
    return await store.insert("fault_events", doc)


async def close_faults(store, device_id: str, ts: datetime, fault_types: set[str] | None = None) -> list[dict]:
    """Close open episodes (optionally only some types) with their duration."""
    closed = []
    for fault in await _open_faults(store, device_id):
        if fault_types is not None and fault.get("fault_type") not in fault_types:
            continue
        started = _as_dt(fault.get("started_at"))
        duration = max(0.0, (ts - started).total_seconds()) if started else 0.0
        patch = {"ended_at": ts, "duration_seconds": round(duration, 1), "updated_at": ts}
        await store.update("fault_events", fault["id"], patch)
        closed.append({**fault, **patch})
    return closed


# ------------------------------------------------------------------ stale sweep

async def sweep_stale_devices(store, now: datetime | None = None) -> dict:
    """Mark devices with no recent reading OFFLINE and open an offline fault.

    The offline episode starts at the last-seen time (when the signal was
    actually lost), so its duration is honest even if this sweep runs late.
    """
    now = now or now_utc()
    from app.services.audit_service import write_project_log

    devices = await store.find("devices", {})
    marked_offline = 0
    faults_started = 0
    for device in devices:
        if effective_status(device, now) != "offline":
            continue
        if device.get("status") != "offline":
            await store.update("devices", device["id"], {"status": "offline", "updated_at": now})
            marked_offline += 1
        last_seen = _as_dt(device.get("last_seen_at"))
        if last_seen is None:
            continue  # never seen: plain offline, not a fault episode
        if await _open_faults(store, device["id"], "offline"):
            continue
        await start_or_touch_fault(
            store,
            project_id=device["project_id"],
            device_id=device["id"],
            fault_type="offline",
            severity="warning",
            message=f"Device offline — no signal since {last_seen.isoformat()}",
            ts=now,
            started_at=last_seen,
        )
        faults_started += 1
        await write_project_log(
            store,
            device["project_id"],
            "device",
            f"Device offline: {device.get('name', device['id'])} — no signal since {last_seen.isoformat()}",
            device_id=device["id"],
            severity="warning",
            metadata={"since": last_seen.isoformat()},
        )
    summary = {"checked": len(devices), "marked_offline": marked_offline, "offline_faults_started": faults_started, "ran_at": now.isoformat()}
    if marked_offline or faults_started:
        log.info("stale sweep: %s", summary)
    return summary


# -------------------------------------------------------------------- retention

async def _purge_older_than(store, coll: str, ts_field: str, cutoff: datetime, keep_if=None) -> int:
    deleted = 0
    for doc in await store.find(coll, {}):
        ts = _as_dt(doc.get(ts_field))
        if ts is None or ts >= cutoff:
            continue
        if keep_if is not None and keep_if(doc):
            continue
        if await store.delete(coll, doc["id"]):
            deleted += 1
    return deleted


async def run_retention_cleanup(store, now: datetime | None = None, retention_hours: float | None = None) -> dict:
    """Delete routine data older than the retention window (see module doc)."""
    now = now or now_utc()
    hours = retention_hours if retention_hours is not None else float(get_settings().data_retention_hours)
    cutoff = now - timedelta(hours=hours)

    summary: dict[str, int] = {}

    # device_states: keep only the newest document per device (single current
    # state). Legacy append-only history rows are deleted here.
    states = await store.find("device_states", {})
    by_device: dict[str, list[dict]] = {}
    for st in states:
        by_device.setdefault(st.get("device_id"), []).append(st)
    states_deleted = 0
    for rows in by_device.values():
        if len(rows) <= 1:
            continue
        newest = max(rows, key=lambda r: (_as_dt(r.get("received_at")) or datetime.min.replace(tzinfo=timezone.utc), r["id"] == r.get("device_id")))
        for row in rows:
            if row["id"] != newest["id"] and await store.delete("device_states", row["id"]):
                states_deleted += 1
    summary["device_states"] = states_deleted

    summary["telemetry"] = await _purge_older_than(store, "telemetry", "received_at", cutoff)
    summary["telemetry_10min"] = await _purge_older_than(store, "telemetry_10min", "bucket_start", cutoff)
    summary["telemetry_hourly"] = await _purge_older_than(store, "telemetry_hourly", "hour_start", cutoff)
    # Normal/routine logs go; warning/error transition logs are fault evidence
    # (and fault_events carry the episodes + durations long-term).
    summary["project_logs"] = await _purge_older_than(
        store, "project_logs", "created_at", cutoff,
        keep_if=lambda d: d.get("severity") in ("warning", "error"),
    )
    summary["alerts"] = await _purge_older_than(
        store, "alerts", "created_at", cutoff,
        keep_if=lambda d: d.get("state") != "resolved",
    )
    summary["system_events"] = await _purge_older_than(store, "system_events", "created_at", cutoff)

    log.info("retention cleanup (cutoff=%s): %s", cutoff.isoformat(), summary)
    return {"cutoff": cutoff.isoformat(), **summary}


async def run_maintenance_cycle(store, now: datetime | None = None) -> dict:
    """Roll up completed tiers, sweep stale devices, prune aged routine data."""
    from app.services.telemetry_rollup import run_rollups

    now = now or now_utc()
    rollup = await run_rollups(store, now=now)
    sweep = await sweep_stale_devices(store, now=now)
    retention = await run_retention_cleanup(store, now=now)
    return {"rollup": rollup, "sweep": sweep, "retention": retention, "ran_at": now.isoformat()}

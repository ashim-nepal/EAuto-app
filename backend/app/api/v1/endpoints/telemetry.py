"""Telemetry ingestion + history + hourly rollup + export (spec §9, §14.1, §16.5).

Atmos policy (docs/project-modules/atmos.md):
- Payloads are normalised (temperature -> temperature_c, humidity ->
  relative_humidity_pct); effective status is evaluated from thresholds.
- A project log (and an alert, when warning/critical/sensor_error) is written
  ONLY when the status changes — steady readings produce no log spam.
- Storage ladder: 15s raw -> 10min -> hourly -> 6-hourly averages; each
  finer tier is deleted once the coarser average is kept (see
  services/telemetry_rollup.py).
"""

import csv
import io
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse, PlainTextResponse

from app.api.deps import get_project_or_404, get_store, require_project_permission
from app.core.config import get_settings
from app.core.errors import err
from app.core.security import hash_token, now_utc
from app.modules import atmos
from app.schemas.common import paginate
from app.schemas.telemetry import TelemetryIngest
from app.services.audit_service import write_audit, write_project_log
from app.services.maintenance import (
    ABNORMAL_STATUSES, age_seconds, close_faults, effective_status, run_retention_cleanup, start_or_touch_fault,
)
from app.services.telemetry_rollup import run_rollups

router = APIRouter(tags=["telemetry"])


def _parse_ts(value: str | None) -> datetime:
    if not value:
        return now_utc()
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return now_utc()


async def _authorize_ingest(request: Request, store, device: dict) -> str:
    """Device API key (X-Device-Key) or user bearer with telemetry.view. Returns source."""
    key = request.headers.get("X-Device-Key", "")
    if key and device.get("api_key_hash") and hash_token(key) == device["api_key_hash"]:
        return "device"
    auth = request.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        from app.api.deps import get_current_user

        user = await get_current_user(request, store)
        from app.core.permissions import user_has_project_permission

        if await user_has_project_permission(store, user, device["project_id"], "telemetry.view"):
            return "user"
        raise err(403, "forbidden", "Missing permission: telemetry.view")
    raise err(401, "unauthorized", "Device key or user authentication required")


async def _latest_state(store, device_id: str) -> dict | None:
    states = await store.find("device_states", {"device_id": device_id})
    if not states:
        return None
    return max(states, key=lambda s: s["received_at"])


@router.post("/devices/{device_id}/telemetry", status_code=201)
async def ingest_telemetry(device_id: str, body: TelemetryIngest, request: Request, store=Depends(get_store)):
    device = await store.get("devices", device_id)
    if not device:
        raise err(404, "not_found", "Device not found")
    source = await _authorize_ingest(request, store, device)
    if body.protocol_version != 1:
        raise err(422, "validation_error", "Unsupported protocol_version")
    if not body.payload:
        raise err(422, "validation_error", "Telemetry payload must not be empty")

    project = await store.get("projects", device["project_id"])
    is_atmos = bool(project and project.get("module_id") == atmos.MODULE_ID)
    payload = atmos.normalize_payload(body.payload) if is_atmos else dict(body.payload)
    status_value = None
    reasons: list[str] = []
    if is_atmos:
        status_value, reasons = atmos.evaluate_status(payload)

    # Firmware identity gate (shared COM3 across projects): when this device
    # declares a firmware_device_id (e.g. "atmos-001"), only payloads carrying
    # exactly that "device_id" count as activity from this station. Foreign
    # readings are rejected BEFORE last_seen_at/status are touched, so data
    # from another project's board on the same port can never mark this
    # device online/active.
    expected_firmware_id = device.get("firmware_device_id")
    if expected_firmware_id:
        firmware_id = payload.get("device_id") if isinstance(payload, dict) else None
        if str(firmware_id or "") != str(expected_firmware_id):
            raise err(
                422,
                "validation_error",
                f"Telemetry device_id {firmware_id!r} does not match this device's "
                f"firmware_device_id {expected_firmware_id!r}; reading ignored",
            )

    # Duplicate message_id handling (before any logging side-effects)
    if body.message_id:
        existing = await store.find_one("telemetry", {"device_id": device["id"], "message_id": body.message_id})
        if existing:
            return {**existing, "duplicate": True}

    ts = now_utc()
    recorded = _parse_ts(body.recorded_at)
    previous = await _latest_state(store, device["id"])
    previous_status = previous.get("status") if previous else None

    # Storage throttle (Atmos ladder): keep at most one raw record per device
    # per telemetry_keep_interval_seconds, but ALWAYS store status transitions
    # so anomalies are never throttled away. device last_seen_at (live status)
    # and status-change logging/alerts run on EVERY reading regardless.
    keep_interval = get_settings().telemetry_keep_interval_seconds
    last_stored_at = previous.get("received_at") if previous else None
    status_changed = is_atmos and status_value != previous_status
    keep = (
        last_stored_at is None
        or status_changed
        or (ts - last_stored_at).total_seconds() >= keep_interval
    )

    await store.update(
        "devices",
        device["id"],
        {"last_seen_at": ts, "status": "online", "atmos_status": status_value, "updated_at": ts},
    )

    saved = None
    if keep:
        doc = {
            "id": str(uuid.uuid4()),
            "project_id": device["project_id"],
            "device_id": device["id"],
            "protocol_version": body.protocol_version,
            "message_id": body.message_id,
            "sequence": body.sequence,
            "payload": payload,
            "source": source,
            "recorded_at": recorded,
            "received_at": ts,
            "status": status_value,
            "sensor_ok": payload.get("sensor_ok") if is_atmos else None,
        }
        saved = await store.insert("telemetry", doc)
        # device_states is ONE current-state document per device (fixed id),
        # upserted — not an append-only history. Retention prunes any legacy
        # duplicate rows; dashboards only ever read the newest state.
        state_doc = {
            "id": device["id"],
            "device_id": device["id"],
            "project_id": device["project_id"],
            "payload": payload,
            "recorded_at": recorded,
            "received_at": ts,
            "status": status_value,
            "sensor_ok": payload.get("sensor_ok") if is_atmos else None,
            "thresholds": payload.get("thresholds") if is_atmos else None,
            "sequence": body.sequence,
        }
        if await store.get("device_states", device["id"]):
            await store.update(
                "device_states", device["id"],
                {k: v for k, v in state_doc.items() if k != "id"},
            )
            state_doc = {**state_doc, "id": device["id"]}
        else:
            await store.insert("device_states", state_doc)

    # Fault episodes: exactly one document per episode (not one per reading).
    # Abnormal status opens/touches its episode; returning to normal closes
    # every open episode with its duration; any reading ends an offline episode.
    closed_faults: list[dict] = []
    if is_atmos:
        if status_value in ABNORMAL_STATUSES:
            await close_faults(store, device["id"], ts, fault_types={"offline"})
            if keep:
                await start_or_touch_fault(
                    store,
                    project_id=device["project_id"],
                    device_id=device["id"],
                    fault_type=status_value,
                    severity=atmos.severity_for_status(status_value),
                    message=f"Atmos {status_value}" + (f": {'; '.join(reasons)}" if reasons else ""),
                    ts=ts,
                    payload=payload,
                )
        elif status_value == atmos.STATUS_NORMAL:
            closed_faults = await close_faults(store, device["id"], ts)
        else:
            await close_faults(store, device["id"], ts, fault_types={"offline"})

    # Status-change-only logging: steady readings stay silent.
    logged_transition = False
    if is_atmos and status_value != previous_status and not (previous_status is None and status_value == atmos.STATUS_NORMAL):
        logged_transition = True
        severity = atmos.severity_for_status(status_value)
        message = f"Atmos status {previous_status or 'unknown'} -> {status_value}" + (f": {'; '.join(reasons)}" if reasons else "")
        metadata = {
            "previous_status": previous_status,
            "status": status_value,
            "reasons": reasons,
            "sequence": body.sequence,
            "temperature_c": payload.get("temperature_c"),
            "relative_humidity_pct": payload.get("relative_humidity_pct"),
            "thresholds": payload.get("thresholds"),
        }
        if closed_faults:
            metadata["closed_faults"] = [
                {
                    "fault_type": f.get("fault_type"),
                    "started_at": f["started_at"].isoformat() if f.get("started_at") else None,
                    "duration_seconds": f.get("duration_seconds"),
                }
                for f in closed_faults
            ]
        await write_project_log(
            store,
            device["project_id"],
            "atmos.status",
            message,
            device_id=device["id"],
            severity=severity,
            metadata=metadata,
        )
        # Resolve alerts left over from the status we just left.
        if previous_status in ABNORMAL_STATUSES:
            for alert in await store.find("alerts", {"device_id": device["id"], "state": "active"}):
                if (alert.get("metadata") or {}).get("status") == previous_status:
                    await store.update("alerts", alert["id"], {"state": "resolved", "resolved_at": ts})
        if status_value in (atmos.STATUS_WARNING, atmos.STATUS_CRITICAL, atmos.STATUS_SENSOR_ERROR):
            await store.insert(
                "alerts",
                {
                    "id": str(uuid.uuid4()),
                    "project_id": device["project_id"],
                    "device_id": device["id"],
                    "title": f"Atmos {status_value.replace('_', ' ')}",
                    "message": message,
                    "severity": severity,
                    "state": "active",
                    "metadata": {"status": status_value, "reasons": reasons, "sequence": body.sequence},
                    "created_at": ts,
                },
            )
    # Reconnected after an offline episode with no atmos status transition to
    # log (e.g. was normal, went silent, came back normal): one info log
    # carrying the offline duration (the fault_events episode keeps it long-term).
    if is_atmos and not logged_transition:
        for fault in closed_faults:
            if fault.get("fault_type") == "offline":
                await write_project_log(
                    store,
                    device["project_id"],
                    "device",
                    f"Device back online after {fault.get('duration_seconds')}s offline",
                    device_id=device["id"],
                    severity="info",
                    metadata={
                        "fault_type": "offline",
                        "started_at": fault["started_at"].isoformat() if fault.get("started_at") else None,
                        "duration_seconds": fault.get("duration_seconds"),
                    },
                )
    if saved is None:
        return {
            "id": str(uuid.uuid4()),
            "project_id": device["project_id"],
            "device_id": device["id"],
            "sequence": body.sequence,
            "message_id": body.message_id,
            "payload": payload,
            "received_at": ts,
            "status": status_value,
            "sensor_ok": payload.get("sensor_ok") if is_atmos else None,
            "accepted": True,
            "throttled": True,
            "duplicate": False,
        }
    return saved


@router.get("/projects/{project_id}/telemetry/latest")
async def latest_telemetry(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("telemetry.view"))):
    """One entry per registered device — including silent/offline ones.

    Freshness comes from devices.last_seen_at (updated on every accepted
    reading): a station with no signal inside the live window is reported
    OFFLINE (is_live=false) with its age, never as online. Devices that have
    never reported still appear, as an offline entry with no readings.
    """
    await get_project_or_404(store, project_id)
    states = await store.find("device_states", {"project_id": project_id})
    by_device: dict[str, dict] = {}
    for s in states:
        current = by_device.get(s["device_id"])
        if not current or s["received_at"] > current["received_at"]:
            by_device[s["device_id"]] = s
    now = now_utc()
    enriched = []
    for device in await store.find("devices", {"project_id": project_id}):
        state = by_device.get(device["id"])
        eff_status = effective_status(device, now)
        live = eff_status == "online"
        age = age_seconds(device, now)
        if state is not None:
            item = dict(state)
            item["is_live"] = live
            item["age_seconds"] = round(age, 1) if age is not None else None
            item["sensor_active"] = bool(live and state.get("sensor_ok") is not False)
            item["device_status"] = eff_status
        else:
            last_seen = device.get("last_seen_at")
            item = {
                "id": device["id"],
                "device_id": device["id"],
                "project_id": project_id,
                "payload": {},
                "status": device.get("atmos_status"),
                "sensor_ok": None,
                "thresholds": None,
                "sequence": None,
                "recorded_at": last_seen,
                "received_at": last_seen,
                "is_live": live,
                "age_seconds": round(age, 1) if age is not None else None,
                "sensor_active": False,
                "device_status": eff_status,
            }
        enriched.append(item)
    return enriched


@router.get("/projects/{project_id}/telemetry/history")
async def telemetry_history(
    project_id: str,
    device_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.view")),
):
    await get_project_or_404(store, project_id)
    filt = {"project_id": project_id}
    if device_id:
        filt["device_id"] = device_id
    items = await store.find("telemetry", filt)
    items.sort(key=lambda x: x["received_at"], reverse=True)
    sliced, total = paginate(items, page, page_size)
    return {"items": sliced, "total": total, "page": page, "page_size": page_size}


async def _tier_list(store, project_id: str, device_id: str | None, from_at: str | None, to_at: str | None, coll: str, ts_field: str):
    filt: dict = {"project_id": project_id}
    if device_id:
        filt["device_id"] = device_id
    items = await store.find(coll, filt)
    if from_at:
        start = _parse_ts(from_at)
        items = [i for i in items if i[ts_field] >= start]
    if to_at:
        end = _parse_ts(to_at)
        items = [i for i in items if i[ts_field] <= end]
    items.sort(key=lambda x: x[ts_field])
    return {"items": items, "total": len(items)}


@router.get("/projects/{project_id}/telemetry/tenmin")
async def telemetry_tenmin(
    project_id: str,
    device_id: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.view")),
):
    """10-minute averages (current hour only; older hours live in hourly/6-hourly tiers)."""
    await get_project_or_404(store, project_id)
    return await _tier_list(store, project_id, device_id, from_at, to_at, "telemetry_10min", "bucket_start")


@router.get("/projects/{project_id}/telemetry/hourly")
async def telemetry_hourly(
    project_id: str,
    device_id: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.view")),
):
    """Hourly averages (current day; completed 6-hour blocks move to the 6-hourly tier). Oldest first."""
    await get_project_or_404(store, project_id)
    return await _tier_list(store, project_id, device_id, from_at, to_at, "telemetry_hourly", "hour_start")


@router.get("/projects/{project_id}/telemetry/sixhourly")
async def telemetry_sixhourly(
    project_id: str,
    device_id: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.view")),
):
    """6-hour averages (4 records/day, kept long-term). Oldest first."""
    await get_project_or_404(store, project_id)
    return await _tier_list(store, project_id, device_id, from_at, to_at, "telemetry_6hourly", "block_start")


TIER_ORDER = ["15s", "10min", "hourly", "6hourly"]
TIER_SPECS = {
    "10min": ("telemetry_10min", "bucket_start"),
    "hourly": ("telemetry_hourly", "hour_start"),
    "6hourly": ("telemetry_6hourly", "block_start"),
}


def _series_point(ts, temperature_c, relative_humidity_pct, samples, granularity):
    return {
        "ts": ts.isoformat(),
        "granularity": granularity,
        "temperature_c": temperature_c,
        "relative_humidity_pct": relative_humidity_pct,
        "samples": samples,
    }


@router.get("/projects/{project_id}/telemetry/series")
async def telemetry_series(
    project_id: str,
    device_id: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    granularity: str = Query(default="auto"),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.view")),
):
    """Unified graph series across the storage ladder.

    granularity=auto picks by span (<=2h: 15s, <=3d: 10min, <=14d: hourly,
    else 6hourly) and falls back to coarser tiers when a tier has no rows
    in range (older tiers are pruned once averaged). Points are oldest first:
    {ts, granularity, temperature_c, relative_humidity_pct, samples} where the
    metric values are averages (min/max/last/count under *_min/*_max).
    """
    await get_project_or_404(store, project_id)
    end = _parse_ts(to_at) if to_at else now_utc()
    start = _parse_ts(from_at) if from_at else end - timedelta(hours=2)
    if granularity == "auto":
        span_hours = (end - start).total_seconds() / 3600
        chosen = "15s" if span_hours <= 2 else "10min" if span_hours <= 72 else "hourly" if span_hours <= 336 else "6hourly"
    elif granularity in ("15s", "raw"):
        chosen = "15s"
    else:
        chosen = granularity
    order = TIER_ORDER[TIER_ORDER.index(chosen):] if chosen in TIER_ORDER else ["hourly"]
    filt: dict = {"project_id": project_id}
    if device_id:
        filt["device_id"] = device_id
    for tier in order:
        if tier == "15s":
            rows = await store.find("telemetry", filt)
            rows = sorted((r for r in rows if start <= r["received_at"] <= end), key=lambda r: r["received_at"])
            points = [
                _series_point(
                    r["received_at"],
                    atmos.numeric_field(r.get("payload") or {}, "temperature_c", "temperature"),
                    atmos.numeric_field(r.get("payload") or {}, "relative_humidity_pct", "humidity"),
                    1,
                    "15s",
                )
                for r in rows
            ]
        else:
            coll, ts_field = TIER_SPECS[tier]
            rows = await store.find(coll, filt)
            rows = sorted((r for r in rows if start <= r[ts_field] <= end), key=lambda r: r[ts_field])
            points = []
            for r in rows:
                t = r.get("temperature_c") or {}
                h = r.get("relative_humidity_pct") or {}
                point = _series_point(r[ts_field], t.get("avg"), h.get("avg"), r.get("samples"), tier)
                point["temperature_c_min"] = t.get("min")
                point["temperature_c_max"] = t.get("max")
                point["relative_humidity_pct_min"] = h.get("min")
                point["relative_humidity_pct_max"] = h.get("max")
                points.append(point)
        if points:
            return {"items": points, "total": len(points), "granularity": tier, "from": start.isoformat(), "to": end.isoformat()}
    return {"items": [], "total": 0, "granularity": order[-1], "from": start.isoformat(), "to": end.isoformat()}


@router.get("/projects/{project_id}/telemetry/export")
async def export_telemetry(
    project_id: str,
    format: str = Query(default="csv"),
    granularity: str = Query(default="hourly"),
    device_id: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.export")),
):
    await get_project_or_404(store, project_id)
    agg_tiers = {
        "hourly": ("telemetry_hourly", "hour_start"),
        "tenmin": ("telemetry_10min", "bucket_start"),
        "6hourly": ("telemetry_6hourly", "block_start"),
    }
    if granularity in agg_tiers:
        coll, ts_field = agg_tiers[granularity]
        filt: dict = {"project_id": project_id}
        if device_id:
            filt["device_id"] = device_id
        rows = await store.find(coll, filt)
        if from_at:
            start = _parse_ts(from_at)
            rows = [r for r in rows if r[ts_field] >= start]
        if to_at:
            end = _parse_ts(to_at)
            rows = [r for r in rows if r[ts_field] <= end]
        rows.sort(key=lambda r: r[ts_field])
        await write_audit(store, "telemetry.exported", actor_user_id=user["id"], project_id=project_id, details={"format": format, "granularity": granularity, "count": len(rows)})
        if format == "json":
            return JSONResponse(content=[{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in r.items()} for r in rows])
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([ts_field, "device_id", "samples", "temperature_c_avg", "temperature_c_min", "temperature_c_max", "relative_humidity_pct_avg", "relative_humidity_pct_min", "relative_humidity_pct_max", "sensor_error_count"])
        for r in rows:
            t = r.get("temperature_c") or {}
            h = r.get("relative_humidity_pct") or {}
            writer.writerow([r[ts_field].isoformat(), r["device_id"], r.get("samples"), t.get("avg"), t.get("min"), t.get("max"), h.get("avg"), h.get("min"), h.get("max"), r.get("sensor_error_count")])
        return PlainTextResponse(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{project_id}-{granularity}.csv"'})

    # granularity=raw
    filt = {"project_id": project_id}
    if device_id:
        filt["device_id"] = device_id
    rows = await store.find("telemetry", filt)
    if from_at:
        start = _parse_ts(from_at)
        rows = [r for r in rows if r["received_at"] >= start]
    if to_at:
        end = _parse_ts(to_at)
        rows = [r for r in rows if r["received_at"] <= end]
    rows.sort(key=lambda r: r["received_at"])
    await write_audit(store, "telemetry.exported", actor_user_id=user["id"], project_id=project_id, details={"format": format, "granularity": granularity, "count": len(rows)})
    if format == "json":
        return JSONResponse(content=[{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in r.items()} for r in rows])
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["received_at", "device_id", "sequence", "message_id", "temperature_c", "relative_humidity_pct", "status", "sensor_ok"])
    for r in rows:
        p = r.get("payload") or {}
        writer.writerow([
            r["received_at"].isoformat(), r["device_id"], r.get("sequence"), r.get("message_id"),
            atmos.numeric_field(p, "temperature_c", "temperature"),
            atmos.numeric_field(p, "relative_humidity_pct", "humidity"),
            r.get("status"), r.get("sensor_ok"),
        ])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{project_id}-raw.csv"'})


@router.post("/projects/{project_id}/telemetry/rollup")
async def trigger_rollup(
    project_id: str,
    device_id: str | None = Query(default=None),
    include_current: bool = Query(default=False),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("telemetry.export")),
):
    """Run the storage ladder (15s raw -> 10min -> hourly -> 6-hourly), prune aged routine data."""
    await get_project_or_404(store, project_id)
    settings = get_settings()
    summary = await run_rollups(
        store,
        retention_hours=settings.telemetry_raw_retention_hours,
        project_id=project_id,
        device_id=device_id,
        include_current=include_current,
    )
    summary["retention"] = await run_retention_cleanup(store)
    await write_audit(store, "telemetry.rollup", actor_user_id=user["id"], project_id=project_id, details={"hours_rolled": summary["hours_rolled"], "raw_deleted": summary["raw_deleted"]})
    return summary


@router.get("/projects/{project_id}/analytics/summary")
async def analytics_summary(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("telemetry.view"))):
    await get_project_or_404(store, project_id)
    items = await store.find("telemetry", {"project_id": project_id})
    numeric: dict[str, list[float]] = {}
    for it in items:
        for key, value in (it.get("payload") or {}).items():
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                numeric.setdefault(key, []).append(float(value))
    fields = {}
    for key, values in numeric.items():
        fields[key] = {"count": len(values), "min": min(values), "max": max(values), "avg": round(sum(values) / len(values), 4), "latest": values[-1]}
    devices = await store.find("devices", {"project_id": project_id})
    hourly = await store.find("telemetry_hourly", {"project_id": project_id})
    return {"project_id": project_id, "devices": len(devices), "telemetry_points": len(items), "hourly_records": len(hourly), "fields": fields}

"""Telemetry ingestion + history (spec §9, §14.1, §16.5). Append-only."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import get_project_or_404, get_store, require_project_permission
from app.core.errors import err
from app.core.security import hash_token, now_utc
from app.schemas.common import paginate
from app.schemas.telemetry import TelemetryIngest
from app.services.audit_service import write_project_log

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

        # Reuse the auth dependency manually (raises on invalid token).
        user = await get_current_user(request, store)
        from app.core.permissions import user_has_project_permission

        if await user_has_project_permission(store, user, device["project_id"], "telemetry.view"):
            return "user"
        raise err(403, "forbidden", "Missing permission: telemetry.view")
    raise err(401, "unauthorized", "Device key or user authentication required")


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
    ts = now_utc()
    recorded = _parse_ts(body.recorded_at)
    doc = {
        "id": str(uuid.uuid4()),
        "project_id": device["project_id"],
        "device_id": device["id"],
        "protocol_version": body.protocol_version,
        "message_id": body.message_id,
        "sequence": body.sequence,
        "payload": body.payload,
        "source": source,
        "recorded_at": recorded,
        "received_at": ts,
    }
    # Duplicate message_id handling (spec §6/Phase 6)
    if body.message_id:
        existing = await store.find_one("telemetry", {"device_id": device["id"], "message_id": body.message_id})
        if existing:
            return {**existing, "duplicate": True}
    saved = await store.insert("telemetry", doc)
    # Latest state kept separately (spec §9 / Phase 6)
    await store.insert("device_states", {"id": str(uuid.uuid4()), "device_id": device["id"], "project_id": device["project_id"], "payload": body.payload, "recorded_at": recorded, "received_at": ts})
    await store.update("devices", device["id"], {"last_seen_at": ts, "status": "online", "updated_at": ts})
    return saved


@router.get("/projects/{project_id}/telemetry/latest")
async def latest_telemetry(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("telemetry.view"))):
    await get_project_or_404(store, project_id)
    states = await store.find("device_states", {"project_id": project_id})
    by_device: dict[str, dict] = {}
    for s in states:
        current = by_device.get(s["device_id"])
        if not current or s["received_at"] > current["received_at"]:
            by_device[s["device_id"]] = s
    return list(by_device.values())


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
    return {"project_id": project_id, "devices": len(devices), "telemetry_points": len(items), "fields": fields}

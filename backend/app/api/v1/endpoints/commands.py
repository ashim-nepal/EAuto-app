"""Remote commands (spec §13.2–13.4, §16.6).

HTTP 201 only means the command was *accepted for processing* — the UI must
wait for the device acknowledgement before showing `executed`.
MQTT publishing is behind MQTT_ENABLED; without a broker the command stays
`pending` (honest state, no fake success).
"""

import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import get_current_user, get_store, require_project_permission
from app.core.errors import err
from app.core.permissions import user_has_project_permission
from app.core.security import hash_token, now_utc
from app.schemas.command import CommandAck, CommandCreate
from app.schemas.common import paginate
from app.services.audit_service import write_audit, write_project_log

router = APIRouter(tags=["commands"])


@router.post("/devices/{device_id}/commands", status_code=201)
async def create_command(device_id: str, body: CommandCreate, store=Depends(get_store), user: dict = Depends(get_current_user)):
    device = await store.get("devices", device_id)
    if not device:
        raise err(404, "not_found", "Device not found")
    if not await user_has_project_permission(store, user, device["project_id"], "device.control.remote"):
        raise err(403, "forbidden", "Missing permission: device.control.remote")
    if body.action not in (device.get("capabilities") or []):
        raise err(422, "unsupported_capability", f"Device does not support capability: {body.action}")
    if body.idempotency_key:
        existing = await store.find_one("commands", {"idempotency_key": body.idempotency_key, "device_id": device_id})
        if existing:
            return existing
    ts = now_utc()
    command = {
        "id": str(uuid.uuid4()),
        "project_id": device["project_id"],
        "device_id": device["id"],
        "action": body.action,
        "parameters": body.parameters,
        "status": "pending",
        "requested_by_user_id": user["id"],
        "requested_by": "user",
        "idempotency_key": body.idempotency_key,
        "created_at": ts,
        "expires_at": ts + timedelta(seconds=body.expires_in_seconds),
        "completed_at": None,
        "result": None,
        "error_code": None,
    }
    saved = await store.insert("commands", command)
    await write_project_log(store, device["project_id"], "command", f"Remote command created: {body.action}", device_id=device["id"], actor_user_id=user["id"], metadata={"command_id": saved["id"], "action": body.action})
    return saved


@router.get("/projects/{project_id}/commands")
async def list_commands(project_id: str, page: int = Query(default=1, ge=1), page_size: int = Query(default=50, ge=1, le=500), store=Depends(get_store), user: dict = Depends(require_project_permission("device.view"))):
    items = await store.find("commands", {"project_id": project_id})
    items.sort(key=lambda c: c["created_at"], reverse=True)
    sliced, total = paginate(items, page, page_size)
    return {"items": sliced, "total": total, "page": page, "page_size": page_size}


@router.get("/commands/{command_id}")
async def get_command(command_id: str, store=Depends(get_store), user: dict = Depends(get_current_user)):
    command = await store.get("commands", command_id)
    if not command:
        raise err(404, "not_found", "Command not found")
    if not await user_has_project_permission(store, user, command["project_id"], "device.view"):
        raise err(403, "forbidden", "Missing permission: device.view")
    if command["status"] in ("pending", "published") and command.get("expires_at") and command["expires_at"] <= now_utc():
        command = await store.update("commands", command_id, {"status": "expired", "completed_at": now_utc()})
    return command


@router.post("/commands/{command_id}/ack")
async def ack_command(command_id: str, body: CommandAck, request: Request, store=Depends(get_store)):
    command = await store.get("commands", command_id)
    if not command:
        raise err(404, "not_found", "Command not found")
    device = await store.get("devices", command["device_id"])
    key = request.headers.get("X-Device-Key", "")
    authorized = bool(device and key and device.get("api_key_hash") and hash_token(key) == device["api_key_hash"])
    if not authorized:
        try:
            user = await get_current_user(request, store)
            authorized = await user_has_project_permission(store, user, command["project_id"], "device.control.remote")
        except Exception:
            authorized = False
    if not authorized:
        raise err(401, "unauthorized", "Device key or authorised user required")
    ts = now_utc()
    if command.get("expires_at") and command["expires_at"] <= ts and command["status"] in ("pending", "published"):
        return await store.update("commands", command_id, {"status": "expired", "completed_at": ts})
    updated = await store.update(
        "commands",
        command_id,
        {"status": body.status, "result": body.result, "error_code": body.error_code, "completed_at": ts if body.status in ("executed", "rejected", "failed") else None},
    )
    if body.status in ("executed", "rejected", "failed"):
        await write_project_log(store, command["project_id"], "command", f"Command {body.status}: {command['action']}", device_id=command["device_id"], severity="info" if body.status == "executed" else "warning", metadata={"command_id": command_id})
    return updated

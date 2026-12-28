"""Projects + device registry (spec §16.4, §12)."""

import uuid

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user, get_project_or_404, get_store, require_project_permission, require_platform_role
from app.core.errors import err
from app.core.permissions import accessible_project_ids
from app.core.security import hash_token, new_opaque_token, now_utc
from app.schemas.project import DeviceCreate, DevicePatch, ProjectCreate, ProjectPatch
from app.services.audit_service import write_audit, write_project_log
from app.services.maintenance import enrich_device

router = APIRouter(prefix="/projects", tags=["projects"])
devices_router = APIRouter(prefix="/devices", tags=["devices"])


@router.get("")
async def list_projects(store=Depends(get_store), user: dict = Depends(get_current_user)):
    allowed = await accessible_project_ids(store, user)
    projects = [p for p in await store.find("projects", {}) if not p.get("archived_at")]
    if allowed is not None:
        projects = [p for p in projects if p["id"] in allowed]
    projects.sort(key=lambda p: p.get("created_at"))
    return projects


@router.post("", status_code=201)
async def create_project(body: ProjectCreate, store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    ts = now_utc()
    project = await store.insert(
        "projects",
        {
            "id": body.id or str(uuid.uuid4()),
            "name": body.name,
            "slug": body.slug or body.name.lower().replace(" ", "-"),
            "module_id": body.module_id,
            "module_version": body.module_version,
            "description": body.description,
            "status": "active",
            "archived_at": None,
            "created_by": actor["id"],
            "created_at": ts,
            "updated_at": ts,
        },
    )
    await write_audit(store, "project.created", actor_user_id=actor["id"], project_id=project["id"], details={"name": body.name})
    return project


@router.get("/{project_id}")
async def get_project(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("project.view"))):
    return await get_project_or_404(store, project_id)


@router.patch("/{project_id}")
async def patch_project(project_id: str, body: ProjectPatch, store=Depends(get_store), actor: dict = Depends(require_project_permission("project.settings.manage"))):
    project = await get_project_or_404(store, project_id)
    patch = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    patch["updated_at"] = now_utc()
    updated = await store.update("projects", project["id"], patch)
    await write_audit(store, "project.updated", actor_user_id=actor["id"], project_id=project_id, details={"fields": list(patch)})
    return updated


@router.get("/{project_id}/devices")
async def list_devices(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("device.view"))):
    await get_project_or_404(store, project_id)
    devices = await store.find("devices", {"project_id": project_id})
    devices.sort(key=lambda d: d.get("created_at"))
    # Effective (freshness-computed) status — a stale stored "online" is
    # reported offline once no reading has arrived inside the live window.
    return [enrich_device({k: v for k, v in d.items() if k != "api_key_hash"}) for d in devices]


@router.post("/{project_id}/devices", status_code=201)
async def create_device(project_id: str, body: DeviceCreate, store=Depends(get_store), actor: dict = Depends(require_project_permission("device.manage"))):
    await get_project_or_404(store, project_id)
    if await store.find_one("devices", {"project_id": project_id, "device_key": body.device_key}):
        raise err(409, "conflict", "A device with this device_key already exists in this project")
    ts = now_utc()
    api_key = new_opaque_token()
    device = await store.insert(
        "devices",
        {
            "id": body.id or str(uuid.uuid4()),
            "project_id": project_id,
            "device_key": body.device_key,
            "firmware_device_id": body.firmware_device_id,
            "name": body.name,
            "hardware_platform": body.hardware_platform,
            "firmware_version": body.firmware_version,
            "connectivity": body.connectivity,
            "protocol_version": body.protocol_version,
            "capabilities": body.capabilities,
            "api_key_hash": hash_token(api_key),
            "status": "offline",
            "last_seen_at": None,
            "created_at": ts,
            "updated_at": ts,
        },
    )
    await write_project_log(store, project_id, "device", f"Device registered: {body.name}", device_id=device["id"], actor_user_id=actor["id"])
    await write_audit(store, "device.registered", actor_user_id=actor["id"], project_id=project_id, details={"device_id": device["id"]})
    # API key returned ONCE at registration; only its hash is stored.
    return {**{k: v for k, v in device.items() if k != "api_key_hash"}, "api_key": api_key}


@devices_router.get("/{device_id}")
async def get_device(device_id: str, store=Depends(get_store), user: dict = Depends(get_current_user)):
    device = await store.get("devices", device_id)
    if not device:
        raise err(404, "not_found", "Device not found")
    from app.core.permissions import user_has_project_permission

    if not await user_has_project_permission(store, user, device["project_id"], "device.view"):
        raise err(403, "forbidden", "Missing permission: device.view")
    return enrich_device({k: v for k, v in device.items() if k != "api_key_hash"})


@devices_router.patch("/{device_id}")
async def patch_device(device_id: str, body: DevicePatch, store=Depends(get_store), actor: dict = Depends(get_current_user)):
    device = await store.get("devices", device_id)
    if not device:
        raise err(404, "not_found", "Device not found")
    from app.core.permissions import user_has_project_permission

    if not await user_has_project_permission(store, actor, device["project_id"], "device.manage"):
        raise err(403, "forbidden", "Missing permission: device.manage")
    patch = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    patch["updated_at"] = now_utc()
    updated = await store.update("devices", device_id, patch)
    return enrich_device({k: v for k, v in updated.items() if k != "api_key_hash"})

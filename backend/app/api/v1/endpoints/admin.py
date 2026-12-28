"""Admin console APIs: overview metrics, audit viewer (spec §18)."""

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_store, require_platform_role, require_super_admin
from app.schemas.common import paginate
from app.services.audit_service import write_audit  # noqa: F401  (re-exported for clarity)
from app.services.gateway_control import gateway_status, start_gateway, stop_gateway
from app.services.maintenance import effective_status

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/overview")
async def overview(store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    users = await store.find("users", {})
    projects = [p for p in await store.find("projects", {}) if not p.get("archived_at")]
    devices = await store.find("devices", {})
    alerts = await store.find("alerts", {})
    commands = await store.find("commands", {})
    return {
        "active_users": sum(1 for u in users if u.get("status") == "active"),
        "total_users": len(users),
        "projects": len(projects),
        "devices": len(devices),
        "devices_online": sum(1 for d in devices if effective_status(d) == "online"),
        "devices_offline": sum(1 for d in devices if effective_status(d) != "online"),
        "open_alerts": sum(1 for a in alerts if a.get("state") == "active"),
        "failed_commands": sum(1 for c in commands if c.get("status") in ("failed", "rejected", "expired")),
        "telemetry_points": await store.count("telemetry"),
    }


@router.get("/gateway/status")
async def get_gateway_status(actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    """Serial gateway state: running?, pid, serial ports, recent log lines."""
    return gateway_status()


@router.post("/gateway/start")
async def post_gateway_start(store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    """Activate the serial gateway (detached; survives API restarts)."""
    try:
        status = start_gateway()
    except FileNotFoundError as exc:
        from app.core.errors import err

        raise err(404, "not_found", str(exc))
    await write_audit(store, "gateway.started", actor_user_id=actor["id"], details={"pid": status.get("pid")})
    return status


@router.post("/gateway/stop")
async def post_gateway_stop(store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    """Close the serial gateway process."""
    status = stop_gateway()
    await write_audit(store, "gateway.stopped", actor_user_id=actor["id"], details={"pid": status.get("stopped_pid")})
    return status


@router.get("/audit-logs")
async def list_audit_logs(project_id: str | None = Query(default=None), page: int = Query(default=1, ge=1), page_size: int = Query(default=50, ge=1, le=500), store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    items = await store.find("audit_logs", {"project_id": project_id} if project_id else {})
    items.sort(key=lambda a: a.get("created_at"), reverse=True)
    sliced, total = paginate(items, page, page_size)
    return {"items": sliced, "total": total, "page": page, "page_size": page_size}

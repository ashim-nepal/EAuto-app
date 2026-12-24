"""Project logs (spec §11). Soft-delete only; telemetry/commands/audit are never touched."""

import csv
import io
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse, PlainTextResponse

from app.api.deps import get_project_or_404, get_store, require_project_permission
from app.core.errors import err
from app.core.security import now_utc
from app.schemas.common import paginate
from app.schemas.log import BulkDeleteRequest, ClearLogsRequest
from app.services.audit_service import write_audit

router = APIRouter(tags=["logs"])


def _apply_filters(items, category, severity, device_id, actor_user_id, q, from_dt, to_dt):
    out = items
    if category:
        out = [i for i in out if i.get("category") == category]
    if severity:
        out = [i for i in out if i.get("severity") == severity]
    if device_id:
        out = [i for i in out if i.get("device_id") == device_id]
    if actor_user_id:
        out = [i for i in out if i.get("actor_user_id") == actor_user_id]
    if q:
        needle = q.lower()
        out = [i for i in out if needle in (i.get("message") or "").lower()]
    if from_dt:
        out = [i for i in out if i.get("created_at") and i["created_at"] >= from_dt]
    if to_dt:
        out = [i for i in out if i.get("created_at") and i["created_at"] <= to_dt]
    return [i for i in out if not i.get("deleted_at")]


def _parse(value: str | None):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        raise err(422, "validation_error", "Invalid date filter")


@router.get("/projects/{project_id}/logs")
async def list_logs(
    project_id: str,
    category: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    device_id: str | None = Query(default=None),
    actor_user_id: str | None = Query(default=None),
    q: str | None = Query(default=None),
    from_at: str | None = Query(default=None, alias="from"),
    to_at: str | None = Query(default=None, alias="to"),
    sort: str = Query(default="newest"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    store=Depends(get_store),
    user: dict = Depends(require_project_permission("logs.view")),
):
    await get_project_or_404(store, project_id)
    items = _apply_filters(await store.find("project_logs", {"project_id": project_id}), category, severity, device_id, actor_user_id, q, _parse(from_at), _parse(to_at))
    items.sort(key=lambda x: x.get("created_at"), reverse=(sort != "oldest"))
    sliced, total = paginate(items, page, page_size)
    return {"items": sliced, "total": total, "page": page, "page_size": page_size}


@router.get("/projects/{project_id}/logs/export")
async def export_logs(project_id: str, format: str = Query(default="json"), store=Depends(get_store), user: dict = Depends(require_project_permission("logs.view"))):
    await get_project_or_404(store, project_id)
    items = [i for i in await store.find("project_logs", {"project_id": project_id}) if not i.get("deleted_at")]
    items.sort(key=lambda x: x.get("created_at"))
    safe = [{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in i.items()} for i in items]
    await write_audit(store, "logs.exported", actor_user_id=user["id"], project_id=project_id, details={"format": format, "count": len(safe)})
    if format == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["id", "created_at", "category", "severity", "device_id", "actor_user_id", "message"])
        writer.writeheader()
        for row in safe:
            writer.writerow({k: row.get(k, "") for k in writer.fieldnames})
        return PlainTextResponse(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{project_id}-logs.csv"'})
    return JSONResponse(content=safe)


@router.delete("/projects/{project_id}/logs/{log_id}")
async def delete_log(project_id: str, log_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("logs.delete"))):
    log = await store.get("project_logs", log_id)
    if not log or log["project_id"] != project_id or log.get("deleted_at"):
        raise err(404, "not_found", "Log not found")
    updated = await store.update("project_logs", log_id, {"deleted_at": now_utc()})
    await write_audit(store, "logs.deleted", actor_user_id=user["id"], project_id=project_id, details={"log_ids": [log_id]})
    return updated


@router.post("/projects/{project_id}/logs/bulk-delete")
async def bulk_delete_logs(project_id: str, body: BulkDeleteRequest, store=Depends(get_store), user: dict = Depends(require_project_permission("logs.delete"))):
    deleted = []
    for log_id in body.log_ids:
        log = await store.get("project_logs", log_id)
        if log and log["project_id"] == project_id and not log.get("deleted_at"):
            await store.update("project_logs", log_id, {"deleted_at": now_utc()})
            deleted.append(log_id)
    await write_audit(store, "logs.bulk_deleted", actor_user_id=user["id"], project_id=project_id, details={"log_ids": deleted})
    return {"deleted": deleted, "count": len(deleted)}


@router.post("/projects/{project_id}/logs/clear")
async def clear_logs(project_id: str, body: ClearLogsRequest, store=Depends(get_store), user: dict = Depends(require_project_permission("logs.delete"))):
    if not body.confirm:
        raise err(422, "confirmation_required", "Clearing project logs requires confirm=true")
    logs = [l for l in await store.find("project_logs", {"project_id": project_id}) if not l.get("deleted_at")]
    for log in logs:
        await store.update("project_logs", log["id"], {"deleted_at": now_utc()})
    await write_audit(store, "logs.cleared", actor_user_id=user["id"], project_id=project_id, details={"count": len(logs)})
    return {"cleared": len(logs)}

"""Alerts + automations (spec §16.6–16.7). Automation *evaluation* runs in the worker."""

import uuid

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_user, get_project_or_404, get_store, require_project_permission
from app.core.errors import err
from app.core.permissions import accessible_project_ids
from app.core.security import now_utc
from app.schemas.command import AutomationCreate
from app.services.audit_service import write_audit

alerts_router = APIRouter(prefix="/alerts", tags=["alerts"])
automations_router = APIRouter(prefix="/automations", tags=["automations"])
project_automations_router = APIRouter(tags=["automations"])


@alerts_router.get("")
async def list_alerts(project_id: str | None = Query(default=None), state: str | None = Query(default=None), store=Depends(get_store), user: dict = Depends(get_current_user)):
    allowed = await accessible_project_ids(store, user)
    items = await store.find("alerts", {})
    if allowed is not None:
        items = [a for a in items if a["project_id"] in allowed]
    if project_id:
        items = [a for a in items if a["project_id"] == project_id]
    if state:
        items = [a for a in items if a.get("state") == state]
    items.sort(key=lambda a: a.get("created_at"), reverse=True)
    return items


@alerts_router.post("/{alert_id}/acknowledge")
async def acknowledge_alert(alert_id: str, store=Depends(get_store), user: dict = Depends(get_current_user)):
    alert = await store.get("alerts", alert_id)
    if not alert:
        raise err(404, "not_found", "Alert not found")
    from app.core.permissions import user_has_project_permission

    if not await user_has_project_permission(store, user, alert["project_id"], "alerts.acknowledge"):
        raise err(403, "forbidden", "Missing permission: alerts.acknowledge")
    return await store.update("alerts", alert_id, {"state": "acknowledged", "acknowledged_by": user["id"], "acknowledged_at": now_utc()})


@automations_router.post("", status_code=201)
async def create_automation(body: AutomationCreate, store=Depends(get_store), user: dict = Depends(get_current_user)):
    from app.core.permissions import user_has_project_permission

    await get_project_or_404(store, body.project_id)
    if not await user_has_project_permission(store, user, body.project_id, "automation.manage"):
        raise err(403, "forbidden", "Missing permission: automation.manage")
    ts = now_utc()
    doc = await store.insert(
        "automations",
        {"id": str(uuid.uuid4()), "project_id": body.project_id, "name": body.name, "device_id": body.device_id, "trigger": body.trigger, "action": body.action, "enabled": body.enabled, "created_by": user["id"], "created_at": ts, "updated_at": ts},
    )
    await write_audit(store, "automation.created", actor_user_id=user["id"], project_id=body.project_id, details={"automation_id": doc["id"]})
    return doc


@project_automations_router.get("/projects/{project_id}/automations")
async def list_automations(project_id: str, store=Depends(get_store), user: dict = Depends(require_project_permission("automation.view"))):
    return await store.find("automations", {"project_id": project_id})


@automations_router.patch("/{automation_id}")
async def patch_automation(automation_id: str, body: AutomationCreate, store=Depends(get_store), user: dict = Depends(get_current_user)):
    doc = await store.get("automations", automation_id)
    if not doc:
        raise err(404, "not_found", "Automation not found")
    from app.core.permissions import user_has_project_permission

    if not await user_has_project_permission(store, user, doc["project_id"], "automation.manage"):
        raise err(403, "forbidden", "Missing permission: automation.manage")
    patch = body.model_dump(exclude_none=True)
    patch["updated_at"] = now_utc()
    return await store.update("automations", automation_id, patch)


@automations_router.post("/{automation_id}/enable")
async def enable_automation(automation_id: str, store=Depends(get_store), user: dict = Depends(get_current_user)):
    return await _set_enabled(automation_id, True, store, user)


@automations_router.post("/{automation_id}/disable")
async def disable_automation(automation_id: str, store=Depends(get_store), user: dict = Depends(get_current_user)):
    return await _set_enabled(automation_id, False, store, user)


async def _set_enabled(automation_id: str, enabled: bool, store, user: dict):
    doc = await store.get("automations", automation_id)
    if not doc:
        raise err(404, "not_found", "Automation not found")
    from app.core.permissions import user_has_project_permission

    if not await user_has_project_permission(store, user, doc["project_id"], "automation.manage"):
        raise err(403, "forbidden", "Missing permission: automation.manage")
    return await store.update("automations", automation_id, {"enabled": enabled, "updated_at": now_utc()})

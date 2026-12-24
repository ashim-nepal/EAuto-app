"""Audit + project-log writers. Records are kept separate (spec §11):
project_logs (user-facing), audit_logs (security/admin), system_events.
Project-log clearing NEVER touches telemetry, commands or audit_logs."""

import uuid

from app.core.security import now_utc


async def write_audit(store, action: str, actor_user_id: str | None = None, project_id: str | None = None, details: dict | None = None) -> dict:
    doc = {
        "id": str(uuid.uuid4()),
        "actor_user_id": actor_user_id,
        "project_id": project_id,
        "action": action,
        "details": details or {},
        "created_at": now_utc(),
    }
    return await store.insert("audit_logs", doc)


async def write_project_log(store, project_id: str, category: str, message: str, *, device_id=None, actor_user_id=None, severity="info", metadata=None) -> dict:
    ts = now_utc()
    doc = {
        "id": str(uuid.uuid4()),
        "project_id": project_id,
        "device_id": device_id,
        "actor_user_id": actor_user_id,
        "category": category,
        "severity": severity,
        "message": message,
        "metadata": metadata or {},
        "created_at": ts,
        "updated_at": ts,
        "deleted_at": None,
    }
    return await store.insert("project_logs", doc)


async def write_system_event(store, event_type: str, message: str, details: dict | None = None) -> dict:
    doc = {"id": str(uuid.uuid4()), "event_type": event_type, "message": message, "details": details or {}, "created_at": now_utc()}
    return await store.insert("system_events", doc)

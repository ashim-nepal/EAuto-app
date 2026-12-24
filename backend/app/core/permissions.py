"""Platform roles + project permission keys + presets (spec §8)."""

PLATFORM_ROLES = ("super_admin", "admin", "user")

PERMISSIONS = (
    "project.view",
    "telemetry.view",
    "telemetry.export",
    "logs.view",
    "logs.delete",
    "alerts.view",
    "alerts.acknowledge",
    "device.view",
    "device.manage",
    "device.control.local",
    "device.control.remote",
    "automation.view",
    "automation.manage",
    "project.settings.manage",
    "project.users.manage",
)

PRESETS: dict[str, list[str]] = {
    "viewer": ["project.view", "telemetry.view", "logs.view", "alerts.view", "device.view"],
    "operator": [
        "project.view", "telemetry.view", "logs.view", "alerts.view", "alerts.acknowledge",
        "device.view", "device.control.local", "device.control.remote", "automation.view",
    ],
    "project_admin": [
        "project.view", "telemetry.view", "telemetry.export", "logs.view", "logs.delete",
        "alerts.view", "alerts.acknowledge", "device.view", "device.manage",
        "device.control.local", "device.control.remote", "automation.view", "automation.manage",
        "project.settings.manage", "project.users.manage",
    ],
}

COMMAND_STATES = ("pending", "published", "received", "executing", "executed", "rejected", "failed", "expired", "cancelled")


async def get_project_grant(store, user_id: str, project_id: str):
    return await store.find_one("project_access", {"user_id": user_id, "project_id": project_id})


async def user_has_project_permission(store, user: dict, project_id: str, permission: str) -> bool:
    """Super-admin bypasses project grants. Everyone else needs an explicit grant (spec §8)."""
    if user.get("platform_role") == "super_admin":
        return True
    grant = await get_project_grant(store, user["id"], project_id)
    if not grant:
        return False
    return permission in (grant.get("permissions") or [])


async def user_project_permissions(store, user: dict, project_id: str) -> list[str]:
    if user.get("platform_role") == "super_admin":
        return list(PERMISSIONS)
    grant = await get_project_grant(store, user["id"], project_id)
    return list(grant.get("permissions") or []) if grant else []


async def accessible_project_ids(store, user: dict) -> list[str] | None:
    """None means all projects (super-admin)."""
    if user.get("platform_role") == "super_admin":
        return None
    grants = await store.find("project_access", {"user_id": user["id"]})
    return [g["project_id"] for g in grants]

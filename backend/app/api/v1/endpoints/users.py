"""Admin user management + project access grants (spec §8.3, §16.3)."""

import uuid

from fastapi import APIRouter, Depends

from app.api.deps import get_project_or_404, get_store, require_platform_role, require_super_admin
from app.core.errors import err
from app.core.permissions import PERMISSIONS, PRESETS
from app.core.security import hash_password, now_utc, password_policy_errors
from app.schemas.user import AccessGrantUpsert, ResetPasswordRequest, UserCreate, UserPatch
from app.services import auth_service
from app.services.audit_service import write_audit

admin_router = APIRouter(prefix="/admin/users", tags=["admin-users"])
access_router = APIRouter(prefix="/admin/projects", tags=["admin-access"])


def _pub(user: dict) -> dict:
    return auth_service.public_user(user)


@admin_router.get("")
async def list_users(store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    users = await store.find("users", {})
    users.sort(key=lambda u: u.get("created_at"))
    return [_pub(u) for u in users]


@admin_router.post("", status_code=201)
async def create_user(body: UserCreate, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    email = body.email.strip().lower()
    if await store.find_one("users", {"email": email}):
        raise err(409, "conflict", "A user with this email already exists")
    if body.platform_role == "super_admin" and actor.get("platform_role") != "super_admin":
        raise err(403, "forbidden", "Only a super-admin can create super-admins")
    policy_errors = password_policy_errors(body.password)
    if policy_errors:
        raise err(422, "weak_password", "Password does not meet the password policy", details={"errors": policy_errors})
    ts = now_utc()
    user = await store.insert(
        "users",
        {
            "id": str(uuid.uuid4()),
            "email": email,
            "username": email,
            "display_name": body.display_name,
            "password_hash": hash_password(body.password),
            "platform_role": body.platform_role,
            "status": "active",
            "created_at": ts,
            "updated_at": ts,
        },
    )
    await write_audit(store, "user.created", actor_user_id=actor["id"], details={"target_user_id": user["id"], "platform_role": body.platform_role})
    return _pub(user)


@admin_router.get("/{user_id}")
async def get_user(user_id: str, store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    user = await store.get("users", user_id)
    if not user:
        raise err(404, "not_found", "User not found")
    return _pub(user)


@admin_router.patch("/{user_id}")
async def patch_user(user_id: str, body: UserPatch, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    user = await store.get("users", user_id)
    if not user:
        raise err(404, "not_found", "User not found")
    patch = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    # Super-admin accounts are protected: they can never be disabled or demoted.
    if user.get("platform_role") == "super_admin":
        if patch.get("status") == "disabled":
            raise err(403, "protected_super_admin", "Super-admin accounts cannot be disabled")
        if patch.get("platform_role") not in (None, "super_admin"):
            raise err(403, "protected_super_admin", "Super-admin accounts cannot be demoted")
    if not patch:
        return _pub(user)
    patch["updated_at"] = now_utc()
    updated = await store.update("users", user_id, patch)
    if patch.get("status") == "disabled" or patch.get("platform_role"):
        await write_audit(store, "user.updated", actor_user_id=actor["id"], details={"target_user_id": user_id, "fields": list(patch)})
    return _pub(updated)


@admin_router.post("/{user_id}/disable")
async def disable_user(user_id: str, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    user = await store.get("users", user_id)
    if not user:
        raise err(404, "not_found", "User not found")
    if user.get("platform_role") == "super_admin":
        raise err(403, "protected_super_admin", "Super-admin accounts cannot be disabled")
    await store.update("users", user_id, {"status": "disabled", "updated_at": now_utc()})
    await auth_service.revoke_all_sessions(store, user_id, actor_user_id=actor["id"])
    await write_audit(store, "user.disabled", actor_user_id=actor["id"], details={"target_user_id": user_id})
    return {**_pub(user), "status": "disabled"}


@admin_router.delete("/{user_id}")
async def delete_user(user_id: str, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    """Permanently delete a non-super-admin user (super-admin only).

    Removes the account, all of its sessions and all project access grants.
    Audit history is retained (append-only) and the deletion itself is audited.
    Super-admin accounts can never be deleted.
    """
    user = await store.get("users", user_id)
    if not user:
        raise err(404, "not_found", "User not found")
    if user.get("platform_role") == "super_admin":
        raise err(403, "protected_super_admin", "Super-admin accounts cannot be deleted")
    if user_id == actor["id"]:
        raise err(403, "forbidden", "You cannot delete your own account")
    email = user.get("email")
    for session in await store.find("sessions", {"user_id": user_id}):
        await store.delete("sessions", session["id"])
    for grant in await store.find("project_access", {"user_id": user_id}):
        await store.delete("project_access", grant["id"])
    await store.delete("users", user_id)
    await write_audit(store, "user.deleted", actor_user_id=actor["id"], details={"target_user_id": user_id, "target_email": email})
    return {"status": "deleted", "user_id": user_id, "email": email}


@admin_router.post("/{user_id}/reset-password")
async def reset_user_password(user_id: str, body: ResetPasswordRequest, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    """Super-admin portal reset: temporary password, forced change at next sign-in, sessions revoked."""
    target = await store.get("users", user_id)
    if not target:
        raise err(404, "not_found", "User not found")
    await auth_service.reset_password(store, target, actor, body.new_password, body.confirm_new_password)
    return {**_pub(await store.get("users", user_id)), "must_change_password": True}


@admin_router.post("/{user_id}/sessions/revoke")
async def revoke_user_sessions(user_id: str, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    if not await store.get("users", user_id):
        raise err(404, "not_found", "User not found")
    count = await auth_service.revoke_all_sessions(store, user_id, actor_user_id=actor["id"])
    return {"revoked_sessions": count}


@access_router.get("/{project_id}/access")
async def list_access(project_id: str, store=Depends(get_store), actor: dict = Depends(require_platform_role("super_admin", "admin"))):
    await get_project_or_404(store, project_id)
    grants = await store.find("project_access", {"project_id": project_id})
    out = []
    for g in grants:
        u = await store.get("users", g["user_id"])
        out.append({**g, "user_email": u.get("email") if u else None, "user_display_name": u.get("display_name") if u else None})
    return out


@access_router.put("/{project_id}/access/{user_id}")
async def upsert_access(project_id: str, user_id: str, body: AccessGrantUpsert, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    await get_project_or_404(store, project_id)
    if not await store.get("users", user_id):
        raise err(404, "not_found", "User not found")
    if body.preset and body.preset not in PRESETS:
        raise err(422, "validation_error", f"Unknown preset: {body.preset}")
    permissions = body.permissions if body.permissions is not None else PRESETS.get(body.preset or "viewer", PRESETS["viewer"])
    invalid = [p for p in permissions if p not in PERMISSIONS]
    if invalid:
        raise err(422, "validation_error", f"Unknown permissions: {', '.join(invalid)}")
    ts = now_utc()
    existing = await store.find_one("project_access", {"user_id": user_id, "project_id": project_id})
    if existing:
        grant = await store.update("project_access", existing["id"], {"preset": body.preset, "permissions": permissions, "updated_at": ts})
    else:
        grant = await store.insert(
            "project_access",
            {"id": str(uuid.uuid4()), "user_id": user_id, "project_id": project_id, "preset": body.preset, "permissions": permissions, "granted_by": actor["id"], "created_at": ts, "updated_at": ts},
        )
    await write_audit(store, "project_access.granted", actor_user_id=actor["id"], project_id=project_id, details={"target_user_id": user_id, "preset": body.preset, "permissions": permissions})
    return grant


@access_router.delete("/{project_id}/access/{user_id}")
async def delete_access(project_id: str, user_id: str, store=Depends(get_store), actor: dict = Depends(require_super_admin)):
    grant = await store.find_one("project_access", {"user_id": user_id, "project_id": project_id})
    if not grant:
        raise err(404, "not_found", "Access grant not found")
    await store.delete("project_access", grant["id"])
    await write_audit(store, "project_access.revoked", actor_user_id=actor["id"], project_id=project_id, details={"target_user_id": user_id})
    return {"status": "revoked"}

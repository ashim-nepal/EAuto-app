"""Login / refresh-rotation / logout with seven-day absolute per-device sessions (spec §7.2)."""

import uuid
from datetime import timedelta

from app.core.config import get_settings
from app.core.errors import err
from app.core.security import (
    create_access_token,
    hash_password,
    hash_token,
    new_opaque_token,
    now_utc,
    password_policy_errors,
    verify_password,
)
from app.services.audit_service import write_audit


def _public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "email": user.get("email"),
        "username": user.get("username"),
        "display_name": user.get("display_name"),
        "platform_role": user.get("platform_role"),
        "status": user.get("status"),
        "must_change_password": bool(user.get("must_change_password")),
        "password_changed_at": user.get("password_changed_at"),
        "created_at": user.get("created_at"),
    }


async def login(store, email: str, password: str, device_label: str | None, device_id: str | None, ip: str | None, user_agent: str | None) -> dict:
    settings = get_settings()
    user = await store.find_one("users", {"email": email.strip().lower()})
    # Generic failure: never reveal whether the account exists (spec §7.3).
    if not user or not verify_password(password, user.get("password_hash", "")):
        raise err(401, "invalid_credentials", "Invalid email or password")
    if user.get("status") != "active":
        raise err(401, "invalid_credentials", "Invalid email or password")

    issued = now_utc()
    session = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "device_id": device_id or str(uuid.uuid4()),
        "device_label": device_label or "Unknown device",
        "token_hash": None,  # filled below
        "prev_token_hash": None,
        "created_at": issued,
        "expires_at": issued + timedelta(days=settings.session_absolute_days),
        "last_used_at": issued,
        "revoked_at": None,
        "revoke_reason": None,
        "ip_address": ip,
        "user_agent": user_agent,
    }
    refresh_token = new_opaque_token()
    session["token_hash"] = hash_token(refresh_token)
    await store.insert("sessions", session)
    await write_audit(store, "auth.login", actor_user_id=user["id"], details={"device_label": session["device_label"]})
    return {
        "access_token": create_access_token(user["id"], session["id"], user["platform_role"]),
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in_minutes": settings.access_token_expire_minutes,
        "session_expires_at": session["expires_at"],
        "session_id": session["id"],
        "user": _public_user(user),
    }


async def _load_session_by_refresh(store, refresh_token: str) -> dict:
    hashed = hash_token(refresh_token)
    session = await store.find_one("sessions", {"token_hash": hashed})
    if session:
        return session, False
    # Presented token matches the previous (already-rotated) hash => reuse attack.
    reused = await store.find_one("sessions", {"prev_token_hash": hashed})
    if reused:
        await store.update("sessions", reused["id"], {"revoked_at": now_utc(), "revoke_reason": "refresh_token_reuse"})
        await write_audit(store, "auth.refresh_reuse_detected", actor_user_id=reused["user_id"], details={"session_id": reused["id"]})
        raise err(401, "token_reuse", "Session revoked. Please sign in again.")
    raise err(401, "invalid_refresh_token", "Invalid refresh token")


async def refresh_session(store, refresh_token: str) -> dict:
    settings = get_settings()
    session, _ = await _load_session_by_refresh(store, refresh_token)
    now = now_utc()
    if session.get("revoked_at") or session.get("expires_at", now) <= now:
        raise err(401, "session_expired", "Session expired. Please sign in again.")
    user = await store.get("users", session["user_id"])
    if not user or user.get("status") != "active":
        raise err(401, "unauthorized", "Account is not active")
    new_token = new_opaque_token()
    await store.update(
        "sessions",
        session["id"],
        {"prev_token_hash": session.get("token_hash"), "token_hash": hash_token(new_token), "last_used_at": now},
    )
    return {
        "access_token": create_access_token(user["id"], session["id"], user["platform_role"]),
        "refresh_token": new_token,
        "token_type": "bearer",
        "expires_in_minutes": settings.access_token_expire_minutes,
        # Absolute seven-day expiry NEVER extends on refresh (spec §7.2).
        "session_expires_at": session["expires_at"],
        "session_id": session["id"],
        "user": _public_user(user),
    }


async def logout(store, session: dict, user: dict) -> None:
    await store.update("sessions", session["id"], {"revoked_at": now_utc(), "revoke_reason": "logout"})
    await write_audit(store, "auth.logout", actor_user_id=user["id"], details={"session_id": session["id"]})


async def revoke_all_sessions(store, user_id: str, actor_user_id: str | None = None) -> int:
    sessions = [s for s in await store.find("sessions", {"user_id": user_id}) if not s.get("revoked_at")]
    for s in sessions:
        await store.update("sessions", s["id"], {"revoked_at": now_utc(), "revoke_reason": "admin_revoke_all"})
    await write_audit(store, "auth.sessions_revoked_all", actor_user_id=actor_user_id or user_id, details={"count": len(sessions)})
    return len(sessions)


async def change_password(store, user: dict, current_session: dict, current_password: str, confirm_current_password: str, new_password: str, confirm_new_password: str) -> None:
    """Strict triple-checked password change.

    Check 1: re-entered current password matches the first entry exactly.
    Check 2: current password verifies against the stored Argon2id hash.
    Check 3: new password (entered twice, must match) passes the strict
             policy and differs from the current password.
    On success: clears must_change_password and revokes every OTHER session.
    """
    if confirm_current_password != current_password:
        raise err(422, "current_password_mismatch", "Re-entered current password does not match")
    if not verify_password(current_password, user.get("password_hash", "")):
        raise err(401, "invalid_current_password", "Current password is incorrect")
    if confirm_new_password != new_password:
        raise err(422, "new_password_mismatch", "New passwords do not match. Please re-enter both fields.")
    policy_errors = password_policy_errors(new_password)
    if policy_errors:
        raise err(422, "weak_password", "New password does not meet the password policy", details={"errors": policy_errors})
    if new_password == current_password or verify_password(new_password, user.get("password_hash", "")):
        raise err(422, "password_reused", "New password must be different from your current password")
    ts = now_utc()
    await store.update("users", user["id"], {"password_hash": hash_password(new_password), "must_change_password": False, "password_changed_at": ts, "updated_at": ts})
    # Revoke all other sessions; keep the session performing the change.
    for s in await store.find("sessions", {"user_id": user["id"]}):
        if s["id"] != current_session.get("id") and not s.get("revoked_at"):
            await store.update("sessions", s["id"], {"revoked_at": ts, "revoke_reason": "password_changed"})
    await write_audit(store, "auth.password_changed", actor_user_id=user["id"], details={"forced": bool(user.get("must_change_password"))})


async def reset_password(store, target: dict, actor: dict, new_password: str, confirm_new_password: str) -> None:
    """Super-admin reset: temporary password + forced change at next sign-in."""
    if confirm_new_password != new_password:
        raise err(422, "new_password_mismatch", "New passwords do not match. Please re-enter both fields.")
    policy_errors = password_policy_errors(new_password)
    if policy_errors:
        raise err(422, "weak_password", "Password does not meet the password policy", details={"errors": policy_errors})
    ts = now_utc()
    await store.update("users", target["id"], {"password_hash": hash_password(new_password), "must_change_password": True, "updated_at": ts})
    await revoke_all_sessions(store, target["id"], actor_user_id=actor["id"])
    await write_audit(store, "user.password_reset", actor_user_id=actor["id"], details={"target_user_id": target["id"]})


def public_user(user: dict) -> dict:
    return _public_user(user)

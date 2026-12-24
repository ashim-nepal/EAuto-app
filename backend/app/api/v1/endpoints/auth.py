"""Auth endpoints (spec §7, §16.2). Login is rate-limited."""

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.api.deps import client_ip, get_current_user, get_store, rate_limited
from app.core.errors import err
from app.core.permissions import accessible_project_ids, user_project_permissions
from app.schemas.auth import ChangePasswordRequest, LoginRequest, RefreshRequest
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
async def login(body: LoginRequest, request: Request, store=Depends(get_store)):
    if rate_limited(f"login:{client_ip(request)}:{body.email.lower()}", limit=10, window_seconds=300):
        raise err(429, "rate_limited", "Too many login attempts. Please wait and retry.")
    result = await auth_service.login(store, body.email, body.password, body.device_label, body.device_id, client_ip(request), request.headers.get("User-Agent"))
    return result


@router.post("/refresh")
async def refresh(body: RefreshRequest, store=Depends(get_store)):
    return await auth_service.refresh_session(store, body.refresh_token)


@router.get("/me")
async def me(request: Request, store=Depends(get_store), user: dict = Depends(get_current_user)):
    project_ids = await accessible_project_ids(store, user)
    projects = await store.find("projects", {}) if project_ids is None else [p for p in await store.find("projects", {}) if p["id"] in project_ids]
    projects = [p for p in projects if not p.get("archived_at")]
    enriched = []
    for p in projects:
        enriched.append({**p, "my_permissions": await user_project_permissions(store, user, p["id"])})
    return {"user": auth_service.public_user(user), "projects": enriched, "session_id": request.state.session["id"]}


@router.post("/change-password")
async def change_password(body: ChangePasswordRequest, request: Request, store=Depends(get_store), user: dict = Depends(get_current_user)):
    """Triple-checked change. Reachable even while must_change_password is set."""
    await auth_service.change_password(
        store,
        user,
        request.state.session,
        body.current_password,
        body.confirm_current_password,
        body.new_password,
        body.confirm_new_password,
    )
    updated = await store.get("users", user["id"])
    return {"status": "password_changed", "user": auth_service.public_user(updated)}


@router.post("/logout")
async def logout(request: Request, store=Depends(get_store), user: dict = Depends(get_current_user)):
    await auth_service.logout(store, request.state.session, user)
    return {"status": "logged_out"}


@router.post("/logout-all")
async def logout_all(store=Depends(get_store), user: dict = Depends(get_current_user)):
    count = await auth_service.revoke_all_sessions(store, user["id"], actor_user_id=user["id"])
    return {"status": "logged_out_all", "revoked_sessions": count}


@router.get("/sessions")
async def list_sessions(request: Request, store=Depends(get_store), user: dict = Depends(get_current_user)):
    from app.core.security import now_utc

    sessions = [s for s in await store.find("sessions", {"user_id": user["id"]}) if not s.get("revoked_at") and s.get("expires_at", now_utc()) > now_utc()]
    sessions.sort(key=lambda s: s["created_at"], reverse=True)
    return [
        {
            "id": s["id"],
            "device_label": s.get("device_label"),
            "device_id": s.get("device_id"),
            "created_at": s.get("created_at"),
            "expires_at": s.get("expires_at"),
            "last_used_at": s.get("last_used_at"),
            "ip_address": s.get("ip_address"),
            "current": s["id"] == request.state.session["id"],
        }
        for s in sessions
    ]


@router.delete("/sessions/{session_id}")
async def revoke_session(session_id: str, request: Request, store=Depends(get_store), user: dict = Depends(get_current_user)):
    session = await store.get("sessions", session_id)
    if not session or session["user_id"] != user["id"]:
        raise err(404, "not_found", "Session not found")
    from app.core.security import now_utc

    await store.update("sessions", session_id, {"revoked_at": now_utc(), "revoke_reason": "user_revoked"})
    return {"status": "revoked"}

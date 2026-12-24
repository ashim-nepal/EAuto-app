"""FastAPI dependencies: store access, authentication, authorization, rate limiting."""

import time
from collections import defaultdict

import jwt
from fastapi import Depends, Request

from app.core.config import get_settings
from app.core.errors import err
from app.core.permissions import user_has_project_permission
from app.core.security import decode_access_token, now_utc


def get_store(request: Request):
    return request.app.state.store


async def get_current_user(request: Request, store=Depends(get_store)) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.lower().startswith("bearer "):
        raise err(401, "unauthorized", "Authentication required")
    token = auth.split(" ", 1)[1].strip()
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise err(401, "token_expired", "Access token expired")
    except jwt.PyJWTError:
        raise err(401, "unauthorized", "Invalid access token")
    if payload.get("type") != "access":
        raise err(401, "unauthorized", "Invalid token type")
    session = await store.get("sessions", payload.get("sid", ""))
    deny = err(401, "unauthorized", "Session is no longer valid. Please sign in again.")
    if not session or session.get("revoked_at") or session.get("expires_at", now_utc()) <= now_utc():
        raise deny
    user = await store.get("users", payload.get("sub", ""))
    if not user or user.get("status") != "active":
        raise deny
    # Forced password change: until the user changes the bootstrap/reset
    # password, only the change/me/refresh/logout paths are reachable.
    if user.get("must_change_password"):
        path = request.url.path
        allowed = ("/auth/change-password", "/auth/me", "/auth/refresh", "/auth/logout", "/auth/logout-all")
        if not any(path.endswith(suffix) for suffix in allowed):
            raise err(403, "password_change_required", "You must change your password before using EAuto")
    request.state.user = user
    request.state.session = session
    return user


def require_platform_role(*roles: str):
    async def guard(user: dict = Depends(get_current_user)) -> dict:
        if user.get("platform_role") not in roles:
            raise err(403, "forbidden", "Insufficient platform permissions")
        return user

    return guard


async def require_super_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("platform_role") != "super_admin":
        raise err(403, "forbidden", "Super-admin access required")
    return user


def require_project_permission(permission: str):
    async def guard(project_id: str, request: Request, user: dict = Depends(get_current_user)):
        allowed = await user_has_project_permission(request.app.state.store, user, project_id, permission)
        if not allowed:
            raise err(403, "forbidden", f"Missing permission: {permission}")
        return user

    return guard


async def get_project_or_404(store, project_id: str) -> dict:
    project = await store.get("projects", project_id)
    if not project or project.get("archived_at"):
        raise err(404, "not_found", "Project not found")
    return project


async def get_device_or_404(store, device_id: str) -> dict:
    device = await store.get("devices", device_id)
    if not device:
        raise err(404, "not_found", "Device not found")
    return device


# --- tiny in-memory rate limiter (foundation; swap for Redis/slowapi at scale) ---
_buckets: dict[str, list[float]] = defaultdict(list)


def rate_limited(key: str, limit: int, window_seconds: int) -> bool:
    """Returns True when the caller should be blocked."""
    now = time.monotonic()
    hits = [t for t in _buckets[key] if now - t < window_seconds]
    _buckets[key] = hits + [now]
    return len(hits) >= limit


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def device_auth(request: Request, device: dict, store) -> bool:
    """Accept a rotating device API key (X-Device-Key) or a user bearer token
    that already carries the required project permission (checked by caller)."""
    key = request.headers.get("X-Device-Key", "")
    if key:
        from app.core.security import hash_token

        expected = device.get("api_key_hash")
        return bool(expected and hash_token(key) == expected)
    return False


settings = get_settings()

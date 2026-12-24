"""Health endpoints (spec §10).

Public status returns ONLY a generic available/unavailable result — no URIs,
hosts, cluster or collection details. Detailed diagnostics require auth;
database detail requires super-admin.
"""

import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.api.deps import get_current_user, get_store, rate_limited, client_ip, require_super_admin
from app.core.config import get_settings
from app.core.security import now_utc
from app.infrastructure.database.store import health_probe_doc

router = APIRouter(tags=["health"])

_cache: dict = {"at": 0.0, "available": False}


async def _db_available(store) -> bool:
    settings = get_settings()
    if time.monotonic() - _cache["at"] < settings.public_status_cache_seconds and "available" in _cache:
        return _cache["available"]
    ok = await store.ping()
    _cache["at"] = time.monotonic()
    _cache["available"] = ok
    return ok


@router.get("/public/service-status")
async def public_service_status(request: Request, store=Depends(get_store)):
    if rate_limited(f"public-status:{client_ip(request)}", limit=60, window_seconds=60):
        return JSONResponse(status_code=429, content={"status": "unavailable", "message": "Too many requests. Please retry shortly.", "checked_at": now_utc().isoformat()})
    available = await _db_available(store)
    body = {
        "status": "available" if available else "unavailable",
        "message": "EAuto sign-in service is available" if available else "EAuto sign-in is temporarily unavailable",
        "checked_at": now_utc().isoformat(),
    }
    return JSONResponse(status_code=200 if available else 503, content=body)


@router.get("/health/live")
async def liveness():
    return {"status": "alive", "checked_at": now_utc().isoformat()}


@router.get("/health/ready")
async def readiness(store=Depends(get_store)):
    ok = await store.ping()
    return JSONResponse(
        status_code=200 if ok else 503,
        content={"status": "ready" if ok else "not_ready", "database": "ok" if ok else "unavailable", "checked_at": now_utc().isoformat()},
    )


@router.get("/health/summary")
async def health_summary(store=Depends(get_store), user: dict = Depends(get_current_user)):
    settings = get_settings()
    db_ok = await store.ping()
    heartbeats = await store.find("system_events", {"event_type": "worker_heartbeat"})
    worker_ok = False
    if heartbeats:
        latest = max(h["created_at"] for h in heartbeats)
        worker_ok = (now_utc() - latest).total_seconds() < 120
    return {
        "api": "healthy",
        "database": "healthy" if db_ok else "unavailable",
        "worker": "healthy" if worker_ok else "unknown",
        "mqtt": "configured" if settings.mqtt_enabled else "not_configured",
        "checked_at": now_utc().isoformat(),
    }


async def _database_detail(store) -> dict:
    started = time.monotonic()
    ping_ok = await store.ping()
    latency_ms = round((time.monotonic() - started) * 1000, 2)
    read_ok = write_ok = False
    if ping_ok:
        try:
            await store.find_one("health_checks", {"id": "health_probe"})
            read_ok = True
        except Exception:
            read_ok = False
        try:
            await store.insert("health_checks", health_probe_doc())
            await store.delete("health_checks", "health_probe")
            write_ok = True
        except Exception:
            write_ok = False
    return {
        "connection": "connected" if ping_ok else "unavailable",
        "ping": ping_ok,
        "read_check": read_ok,
        "write_check": write_ok,
        "latency_ms": latency_ms,
        "mode": getattr(store, "mode", "unknown"),
        "provider_metrics": "unavailable",
        "provider_metrics_note": "Not provided by the current hosting tier" ,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/admin/health/database")
async def admin_database_health(store=Depends(get_store), user: dict = Depends(require_super_admin)):
    return await _database_detail(store)


@router.get("/admin/health/services")
async def admin_services_health(store=Depends(get_store), user: dict = Depends(require_super_admin)):
    settings = get_settings()
    heartbeats = await store.find("system_events", {"event_type": "worker_heartbeat"})
    latest = max((h["created_at"] for h in heartbeats), default=None)
    return {
        "api": {"status": "healthy"},
        "database": await _database_detail(store),
        "worker": {
            "status": "healthy" if latest and (now_utc() - latest).total_seconds() < 120 else "unknown",
            "last_heartbeat_at": latest.isoformat() if latest else None,
        },
        "mqtt": {"status": "configured" if settings.mqtt_enabled else "not_configured", "broker_host": settings.mqtt_broker_host if settings.mqtt_enabled else None},
        "checked_at": now_utc().isoformat(),
    }

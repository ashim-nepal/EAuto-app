"""EAuto API — FastAPI application factory (spec Phase 1–2)."""

import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.logging import get_logger, setup_logging
from app.infrastructure.database.store import create_store
from app.services.seed import seed_demo

log = get_logger("eauto.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    setup_logging(settings.log_level)
    store = await create_store(settings)
    app.state.store = store
    await store.ensure_indexes()
    if settings.seed_demo and not settings.is_production:
        seeded = await seed_demo(store)
        if seeded:
            log.info("development demo data seeded (see README for local credentials)")
    log.info("%s API ready (env=%s, store=%s)", settings.app_name, settings.app_env, getattr(store, "mode", "?"))
    yield
    await store.close()
    log.info("shutdown complete")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        description="EAuto (Embedded Automation) platform API — /api/v1",
        version="2.0.0",
        lifespan=lifespan,
    )
    register_error_handlers(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request.state.request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        started = time.monotonic()
        response = await call_next(request)
        response.headers["X-Request-Id"] = request.state.request_id
        log.info("%s %s -> %s (%.1fms)", request.method, request.url.path, response.status_code, (time.monotonic() - started) * 1000)
        return response

    @app.get("/", tags=["root"])
    async def root():
        return {"name": settings.app_name, "version": "2.0.0", "docs": "/docs", "api_v1": settings.api_v1_prefix}

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()

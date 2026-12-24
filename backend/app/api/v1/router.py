from fastapi import APIRouter

from app.api.v1.endpoints import admin, alerts_automations, auth, commands, health, logs, projects, telemetry, users

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.admin_router)
api_router.include_router(users.access_router)
api_router.include_router(projects.router)
api_router.include_router(projects.devices_router)
api_router.include_router(telemetry.router)
api_router.include_router(commands.router)
api_router.include_router(logs.router)
api_router.include_router(alerts_automations.alerts_router)
api_router.include_router(alerts_automations.automations_router)
api_router.include_router(alerts_automations.project_automations_router)
api_router.include_router(admin.router)

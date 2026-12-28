"""Development demo seed (disabled in production).

Creates: super-admin@eauto.local, demo operator, the Project Atmos project,
and one demo device. Printed credentials are for local Expo Go testing only.
"""

import uuid

from app.core.permissions import PRESETS
from app.core.security import hash_password, hash_token, new_opaque_token, now_utc
from app.core.logging import get_logger

log = get_logger("eauto.seed")

DEMO_SUPERADMIN = {"email": "superadmin@eauto.local", "password": "Superadmin@123"}
DEMO_USER = {"email": "demo@eauto.local", "password": "DemoUser123!"}
ATMOS_PROJECT_ID = "project-atmos"
DEMO_DEVICE_ID = "device-atmos-001"


async def create_superadmin(store, email: str, password: str, display_name: str = "Super Admin") -> dict:
    ts = now_utc()
    user = {
        "id": str(uuid.uuid4()),
        "email": email.strip().lower(),
        "username": email.strip().lower(),
        "display_name": display_name,
        "password_hash": hash_password(password),
        "platform_role": "super_admin",
        "status": "active",
        "must_change_password": True,  # bootstrap credential must be replaced at first sign-in
        "password_changed_at": None,
        "created_at": ts,
        "updated_at": ts,
    }
    return await store.insert("users", user)


async def seed_demo(store) -> dict | None:
    """Idempotent: only seeds when the users collection is empty."""
    settings_note = {}
    if await store.count("users") > 0:
        return None
    ts = now_utc()
    super_admin = await create_superadmin(store, DEMO_SUPERADMIN["email"], DEMO_SUPERADMIN["password"])
    demo = await store.insert(
        "users",
        {
            "id": str(uuid.uuid4()),
            "email": DEMO_USER["email"],
            "username": DEMO_USER["email"],
            "display_name": "Demo Operator",
            "password_hash": hash_password(DEMO_USER["password"]),
            "platform_role": "user",
            "status": "active",
            "must_change_password": False,
            "password_changed_at": None,
            "created_at": ts,
            "updated_at": ts,
        },
    )
    project = await store.insert(
        "projects",
        {
            "id": ATMOS_PROJECT_ID,
            "name": "Project Atmos — Intelli EnvironStation",
            "slug": "atmos",
            "module_id": "atmos",
            "module_version": "1.0",
            "description": "First EAuto project module (foundation demo data).",
            "status": "active",
            "archived_at": None,
            "created_by": super_admin["id"],
            "created_at": ts,
            "updated_at": ts,
        },
    )
    await store.insert(
        "project_access",
        {
            "id": str(uuid.uuid4()),
            "user_id": demo["id"],
            "project_id": ATMOS_PROJECT_ID,
            "preset": "operator",
            "permissions": list(PRESETS["operator"]),
            "granted_by": super_admin["id"],
            "created_at": ts,
            "updated_at": ts,
        },
    )
    api_key = new_opaque_token()
    device = await store.insert(
        "devices",
        {
            "id": DEMO_DEVICE_ID,
            "project_id": ATMOS_PROJECT_ID,
            "device_key": "atmos-station-001",
            "firmware_device_id": "atmos-001",
            "name": "Atmos Station 001",
            "hardware_platform": "ESP32",
            "firmware_version": "0.1.0-demo",
            "connectivity": "wifi_mqtt",
            "protocol_version": 1,
            "capabilities": ["temperature.read", "humidity.read", "led.green.set", "buzzer.set"],
            "api_key_hash": hash_token(api_key),
            # Never seen yet: offline until the first real reading arrives
            # (effective status is freshness-computed on read regardless).
            "status": "offline",
            "last_seen_at": None,
            "created_at": ts,
            "updated_at": ts,
        },
    )
    settings_note = {"super_admin": DEMO_SUPERADMIN["email"], "demo_user": DEMO_USER["email"], "device_api_key": api_key}
    log.info("demo seed created (super-admin=%s, demo user=%s)", DEMO_SUPERADMIN["email"], DEMO_USER["email"])
    return {"super_admin": super_admin, "demo_user": demo, "project": project, "device": device, **settings_note}

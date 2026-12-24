"""CLI bootstrap commands (spec §20.5).

    python -m app.cli create-superadmin [--email X --password Y]
    python -m app.cli seed-demo

No public endpoint can create an administrator. create-superadmin refuses
to run when a super-admin already exists.
"""

import argparse
import asyncio
import getpass
import sys

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.infrastructure.database.store import create_store
from app.services.seed import DEMO_SUPERADMIN, DEMO_USER, create_superadmin, seed_demo
from app.core.security import hash_password, now_utc, password_policy_errors


async def _ensure_store():
    settings = get_settings()
    return await create_store(settings)


async def cmd_create_superadmin(args) -> int:
    store = await _ensure_store()
    try:
        existing = [u for u in await store.find("users", {}) if u.get("platform_role") == "super_admin"]
        if existing:
            print("A super-admin already exists. Refusing to create another via bootstrap.")
            return 1
        email = args.email or input("Super-admin email: ").strip()
        password = args.password or getpass.getpass("Super-admin password: ")
        policy_errors = password_policy_errors(password)
        if policy_errors:
            print("Password rejected by policy:")
            for e in policy_errors:
                print(f"  - {e}")
            return 1
        user = await create_superadmin(store, email, password)
        print(f"Super-admin created: {user['email']} (id={user['id']})")
        print("Change this password after first sign-in in production.")
        return 0
    finally:
        await store.close()


async def cmd_ensure_superadmin(args) -> int:
    """Create OR update the super-admin in the configured database.

    Sets the given password (default: Superadmin@123), marks
    must_change_password=True so the super-admin must replace it through the
    portal at first sign-in, and revokes any existing sessions.
    """
    store = await _ensure_store()
    try:
        email = (args.email or "superadmin@eauto.local").strip().lower()
        password = args.password or "Superadmin@123"
        errors = password_policy_errors(password)
        if errors:
            print("Password rejected by policy:")
            for e in errors:
                print(f"  - {e}")
            return 1
        existing = await store.find_one("users", {"email": email})
        ts = now_utc()
        if existing:
            await store.update(
                "users",
                existing["id"],
                {
                    "password_hash": hash_password(password),
                    "platform_role": "super_admin",
                    "status": "active",
                    "must_change_password": True,
                    "updated_at": ts,
                },
            )
            for s in await store.find("sessions", {"user_id": existing["id"]}):
                if not s.get("revoked_at"):
                    await store.update("sessions", s["id"], {"revoked_at": ts, "revoke_reason": "superadmin_bootstrap"})
            print(f"Super-admin updated in database: {email} (password set, must change at next sign-in; old sessions revoked)")
        else:
            user = await create_superadmin(store, email, password)
            print(f"Super-admin created in database: {user['email']} (must change password at first sign-in)")
        return 0
    finally:
        await store.close()


async def cmd_seed_demo() -> int:
    store = await _ensure_store()
    try:
        seeded = await seed_demo(store)
        if not seeded:
            print("Users already exist; demo seed skipped.")
            return 0
        print("Demo data seeded:")
        print(f"  Super-admin : {DEMO_SUPERADMIN['email']} / {DEMO_SUPERADMIN['password']}")
        print(f"  Demo user   : {DEMO_USER['email']} / {DEMO_USER['password']}")
        print(f"  Demo device API key (X-Device-Key): {seeded.get('device_api_key')}")
        return 0
    finally:
        await store.close()


def main() -> int:
    parser = argparse.ArgumentParser(prog="eauto-admin", description="EAuto administration CLI")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-superadmin", help="Create the first super-admin (only when none exists)")
    p.add_argument("--email", default=None)
    p.add_argument("--password", default=None)
    p2 = sub.add_parser("ensure-superadmin", help="Create/update super-admin in DB with given password (default Superadmin@123, must-change on)")
    p2.add_argument("--email", default="superadmin@eauto.local")
    p2.add_argument("--password", default="Superadmin@123")
    sub.add_parser("seed-demo", help="Seed development demo data (super-admin, demo user, Atmos project/device)")
    args = parser.parse_args()
    setup_logging(get_settings().log_level)
    if args.command == "create-superadmin":
        return asyncio.run(cmd_create_superadmin(args))
    if args.command == "ensure-superadmin":
        return asyncio.run(cmd_ensure_superadmin(args))
    if args.command == "seed-demo":
        return asyncio.run(cmd_seed_demo())
    return 1


if __name__ == "__main__":
    sys.exit(main())

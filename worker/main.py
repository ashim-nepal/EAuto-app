"""EAuto worker — persistent process (spec §3.1, Phase 11).

Responsibilities (foundation): heartbeat to the API store so admin health can
report worker freshness. MQTT subscription + automation evaluation plug in
here (Phase 11/12) — do NOT run this inside a short-lived serverless function.

Run:  python main.py [--interval 30]
Config via backend/.env-compatible variables (WORKER_HEARTBEAT_INTERVAL).
When MONGODB_URI is set it writes heartbeats to MongoDB `system_events`;
otherwise it prints heartbeats (dev demo without a database).
"""

import argparse
import asyncio
import os
import sys
import time
import uuid
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.core.config import get_settings  # noqa: E402
from app.infrastructure.database.store import create_store  # noqa: E402
from app.services.audit_service import write_system_event  # noqa: E402
from app.services.maintenance import run_maintenance_cycle  # noqa: E402


async def heartbeat_loop(store, interval: int) -> None:
    print(f"[worker] heartbeat every {interval}s (store={getattr(store, 'mode', '?')})", flush=True)
    while True:
        await write_system_event(store, "worker_heartbeat", "worker alive", {"process_id": str(uuid.uuid4())[:8], "at": datetime.now(timezone.utc).isoformat()})
        print(f"[worker] heartbeat {datetime.now(timezone.utc).isoformat()}", flush=True)
        await asyncio.sleep(interval)


async def rollup_loop(store, settings, interval: int) -> None:
    """Rollup tiers + stale-device offline sweep + 24h retention pruning."""
    while True:
        try:
            cycle = await run_maintenance_cycle(store)
            summary = cycle["rollup"]
            if summary["hours_rolled"]:
                print(f"[worker] rollup: {summary['hours_rolled']} hour(s) averaged, {summary['raw_deleted']} raw deleted", flush=True)
            if cycle["sweep"]["marked_offline"] or cycle["sweep"]["offline_faults_started"]:
                print(f"[worker] stale sweep: {cycle['sweep']}", flush=True)
            pruned = {k: v for k, v in cycle["retention"].items() if k != "cutoff" and v}
            if pruned:
                print(f"[worker] retention pruned: {pruned}", flush=True)
        except Exception as exc:  # keep heartbeat alive on rollup errors
            print(f"[worker] maintenance error ({type(exc).__name__})", flush=True)
        await asyncio.sleep(interval)


async def main() -> int:
    parser = argparse.ArgumentParser(description="EAuto persistent worker")
    parser.add_argument("--interval", type=int, default=int(os.environ.get("WORKER_HEARTBEAT_INTERVAL", "30")))
    parser.add_argument("--rollup-interval", type=int, default=int(os.environ.get("WORKER_ROLLUP_INTERVAL_SECONDS", "60")))
    args = parser.parse_args()
    settings = get_settings()
    store = await create_store(settings)
    try:
        # MQTT automation/command consumers attach here in Phase 11/12.
        await asyncio.gather(
            heartbeat_loop(store, args.interval),
            rollup_loop(store, settings, args.rollup_interval),
        )
    except KeyboardInterrupt:
        print("[worker] stopped")
    finally:
        await store.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))

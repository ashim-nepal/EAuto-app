"""Async document store abstraction.

MongoStore  — Motor/MongoDB Atlas (production & local Mongo).
MemoryStore — in-process dict store used when no Mongo URI is configured
              (development demo only; data resets on restart) and in tests.

Both expose the same small async interface used by services/endpoints:
ping / get / find_one / find / insert / update($set merge) / delete / count.
Filters are equality matches on top-level fields.
"""

from __future__ import annotations

import copy
from datetime import datetime, timezone

from app.core.logging import get_logger

log = get_logger("eauto.db")

COLLECTIONS = (
    "users", "sessions", "projects", "project_access", "devices", "device_credentials",
    "device_states", "telemetry", "telemetry_10min", "telemetry_hourly", "telemetry_6hourly", "commands", "automations", "automation_runs",
    "alerts", "project_logs", "audit_logs", "system_events", "health_checks", "fault_events",
)


def _matches(doc: dict, filt: dict) -> bool:
    # None filter value matches a missing key or an explicit null (soft-delete friendly).
    return all(doc.get(k) == v for k, v in filt.items())


class MemoryStore:
    mode = "memory"

    def __init__(self) -> None:
        self._data: dict[str, dict[str, dict]] = {c: {} for c in COLLECTIONS}

    async def ping(self) -> bool:
        return True

    async def ensure_indexes(self) -> None:
        return None

    async def get(self, coll: str, doc_id: str):
        doc = self._data[coll].get(doc_id)
        return copy.deepcopy(doc) if doc else None

    async def find_one(self, coll: str, filt: dict):
        for doc in self._data[coll].values():
            if _matches(doc, filt):
                return copy.deepcopy(doc)
        return None

    async def find(self, coll: str, filt: dict | None = None) -> list[dict]:
        filt = filt or {}
        return [copy.deepcopy(d) for d in self._data[coll].values() if _matches(d, filt)]

    async def insert(self, coll: str, doc: dict) -> dict:
        self._data[coll][doc["id"]] = copy.deepcopy(doc)
        return copy.deepcopy(doc)

    async def update(self, coll: str, doc_id: str, patch: dict):
        doc = self._data[coll].get(doc_id)
        if not doc:
            return None
        doc.update(copy.deepcopy(patch))
        return copy.deepcopy(doc)

    async def delete(self, coll: str, doc_id: str) -> bool:
        return self._data[coll].pop(doc_id, None) is not None

    async def count(self, coll: str, filt: dict | None = None) -> int:
        return len(await self.find(coll, filt))

    async def close(self) -> None:
        return None


class MongoStore:
    mode = "mongodb"

    def __init__(self, uri: str, database: str) -> None:
        from motor.motor_asyncio import AsyncIOMotorClient

        self._client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=2000, connectTimeoutMS=2000)
        self._db = self._client[database]

    async def ping(self) -> bool:
        try:
            await self._client.admin.command("ping")
            return True
        except Exception:
            return False

    async def ensure_indexes(self) -> None:
        specs = [
            ("users", [("email", 1)], {"unique": True, "sparse": True}),
            ("sessions", [("token_hash", 1)], {"unique": True, "sparse": True}),
            ("sessions", [("prev_token_hash", 1)], {"sparse": True}),
            ("sessions", [("user_id", 1), ("expires_at", 1)], {}),
            ("project_access", [("user_id", 1), ("project_id", 1)], {"unique": True}),
            ("devices", [("project_id", 1), ("device_key", 1)], {"unique": True}),
            ("telemetry", [("project_id", 1), ("device_id", 1), ("received_at", -1)], {}),
            ("telemetry_10min", [("project_id", 1), ("device_id", 1), ("bucket_start", -1)], {"unique": True}),
            ("telemetry_hourly", [("project_id", 1), ("device_id", 1), ("hour_start", -1)], {"unique": True}),
            ("telemetry_6hourly", [("project_id", 1), ("device_id", 1), ("block_start", -1)], {"unique": True}),
            ("commands", [("project_id", 1), ("device_id", 1), ("created_at", -1)], {}),
            ("commands", [("idempotency_key", 1)], {"sparse": True}),
            ("project_logs", [("project_id", 1), ("created_at", -1)], {}),
            ("audit_logs", [("created_at", -1), ("actor_user_id", 1)], {}),
            ("alerts", [("project_id", 1), ("state", 1), ("created_at", -1)], {}),
            ("fault_events", [("device_id", 1), ("ended_at", 1), ("started_at", -1)], {}),
            ("fault_events", [("project_id", 1), ("started_at", -1)], {}),
            ("sessions", [("expires_at", 1)], {"expireAfterSeconds": 86400 * 30}),
        ]
        for coll, keys, opts in specs:
            try:
                await self._db[coll].create_index(keys, **opts)
            except Exception as exc:  # never log URIs/secrets
                log.warning("index init skipped for %s: %s", coll, type(exc).__name__)

    @staticmethod
    def _prepare(doc: dict) -> dict:
        out = dict(doc)
        out["_id"] = out.pop("id")
        return MongoStore._dates_to_naive(out)

    @staticmethod
    def _restore(doc: dict) -> dict:
        out = dict(doc)
        out["id"] = str(out.pop("_id"))
        return MongoStore._dates_to_aware(out)

    @staticmethod
    def _dates_to_naive(value):
        """Aware datetimes -> naive UTC for BSON storage (PyMongo decodes naive)."""
        if isinstance(value, datetime):
            if value.tzinfo is not None:
                return value.astimezone(timezone.utc).replace(tzinfo=None)
            return value
        if isinstance(value, dict):
            return {k: MongoStore._dates_to_naive(v) for k, v in value.items()}
        if isinstance(value, list):
            return [MongoStore._dates_to_naive(v) for v in value]
        return value

    @staticmethod
    def _dates_to_aware(value):
        """Naive datetimes from MongoDB -> aware UTC (matches now_utc()/memory store)."""
        if isinstance(value, datetime):
            return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        if isinstance(value, dict):
            return {k: MongoStore._dates_to_aware(v) for k, v in value.items()}
        if isinstance(value, list):
            return [MongoStore._dates_to_aware(v) for v in value]
        return value

    async def get(self, coll: str, doc_id: str):
        doc = await self._db[coll].find_one({"_id": doc_id})
        return self._restore(doc) if doc else None

    async def find_one(self, coll: str, filt: dict):
        doc = await self._db[coll].find_one(filt)
        return self._restore(doc) if doc else None

    async def find(self, coll: str, filt: dict | None = None) -> list[dict]:
        cursor = self._db[coll].find(filt or {})
        return [self._restore(d) async for d in cursor]

    async def insert(self, coll: str, doc: dict) -> dict:
        await self._db[coll].insert_one(self._prepare(doc))
        return self._restore({**doc, "_id": doc["id"]})

    async def update(self, coll: str, doc_id: str, patch: dict):
        await self._db[coll].update_one({"_id": doc_id}, {"$set": patch})
        return await self.get(coll, doc_id)

    async def delete(self, coll: str, doc_id: str) -> bool:
        res = await self._db[coll].delete_one({"_id": doc_id})
        return res.deleted_count > 0

    async def count(self, coll: str, filt: dict | None = None) -> int:
        return await self._db[coll].count_documents(filt or {})

    async def close(self) -> None:
        self._client.close()


async def create_store(settings) -> object:
    """Prefer MongoDB Atlas/local Mongo; fall back to the memory store in development."""
    uri = (settings.mongodb_uri or "").strip()
    if uri and "<" not in uri:
        store = MongoStore(uri, settings.mongodb_database)
        if await store.ping():
            log.info("connected to MongoDB (database=%s)", settings.mongodb_database)
            return store
        await store.close()
        if settings.is_production:
            log.error("MongoDB unreachable in production; readiness will report unavailable")
            return MongoStore(uri, settings.mongodb_database)
        log.warning("MongoDB unreachable; using in-memory dev store (configure MONGODB_URI for persistence)")
    else:
        log.warning("MONGODB_URI not configured; using in-memory dev store")
    return MemoryStore()


def health_probe_doc() -> dict:
    return {"id": "health_probe", "checked_at": datetime.now(timezone.utc), "value": 1}

"""Typed settings (spec §21). Values come from backend/.env — never hard-code secrets."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env resolved relative to this file (backend/app/core/config.py),
# so the API, worker and CLIs find the same config from any working directory.
_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_BACKEND_ENV, env_file_encoding="utf-8", extra="ignore")

    app_name: str = "EAuto"
    app_env: str = "development"
    debug: bool = True
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"

    mongodb_uri: str = ""  # empty => in-memory dev store
    mongodb_database: str = "eauto_dev"

    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    session_absolute_days: int = 7  # absolute per-device session lifetime (spec §7.2)

    web_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    public_status_cache_seconds: int = 15

    seed_demo: bool = True  # dev-only; ignored when app_env == "production"

    # Atmos storage ladder: ingest keeps at most one raw record per device
    # per this many seconds; rollups then average 10min -> hourly -> 6-hourly
    # and delete each finer tier once the coarser one is kept
    # (services/telemetry_rollup.py).
    telemetry_keep_interval_seconds: int = 15
    telemetry_raw_retention_hours: float = 24.0  # legacy pass-through, see rollup

    # Freshness + slim-database maintenance (services/maintenance.py):
    # a device is ONLINE only while a reading arrived within this window
    # (firmware sends every ~2.5s); after it the effective status is OFFLINE
    # no matter what stale value is stored in the devices collection.
    device_live_window_seconds: int = 60
    # Normal/routine data (raw + 10min + hourly tiers, info logs, resolved
    # alerts, system events, duplicate device_states) older than this is
    # deleted by the retention sweep. Fault episodes (with duration) and
    # 6-hourly aggregates are retained as the long-term record.
    data_retention_hours: float = 24.0
    maintenance_enabled: bool = True
    maintenance_interval_seconds: int = 60

    mqtt_enabled: bool = False
    mqtt_broker_host: str = "localhost"
    mqtt_broker_port: int = 8883
    mqtt_username: str = ""
    mqtt_password: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.web_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()

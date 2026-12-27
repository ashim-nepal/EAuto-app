"""Collection names (spec §9.1). Documents are plain dicts validated by schemas/."""

COLLECTIONS = (
    "users", "sessions", "projects", "project_access", "devices", "device_credentials",
    "device_states", "telemetry", "telemetry_10min", "telemetry_hourly", "telemetry_6hourly", "commands", "automations", "automation_runs",
    "alerts", "project_logs", "audit_logs", "system_events", "notification_preferences",
    "health_checks",
)

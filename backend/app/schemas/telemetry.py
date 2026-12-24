from typing import Any

from pydantic import BaseModel, Field


class TelemetryIngest(BaseModel):
    """Versioned telemetry envelope (spec §14.1)."""

    protocol_version: int = 1
    message_type: str = "telemetry"
    device_id: str | None = None
    project_id: str | None = None
    message_id: str | None = None
    sequence: int | None = None
    recorded_at: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)

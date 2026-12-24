from typing import Any, Literal

from pydantic import BaseModel, Field


class CommandCreate(BaseModel):
    action: str = Field(min_length=1, max_length=120, description="Capability key, e.g. servo.angle.set")
    parameters: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str | None = Field(default=None, max_length=200)
    expires_in_seconds: int = Field(default=60, ge=5, le=3600)


class CommandAck(BaseModel):
    status: Literal["executed", "rejected", "failed", "received", "executing"]
    result: dict[str, Any] = Field(default_factory=dict)
    error_code: str | None = None


class AutomationCreate(BaseModel):
    project_id: str
    name: str = Field(min_length=1, max_length=200)
    device_id: str | None = None
    trigger: dict[str, Any] = Field(default_factory=dict)
    action: dict[str, Any] = Field(default_factory=dict)
    enabled: bool = False

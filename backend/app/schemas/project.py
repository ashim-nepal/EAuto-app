from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    id: str | None = Field(default=None, max_length=120, description="Optional stable slug id, e.g. project-atmos")
    name: str = Field(min_length=1, max_length=200)
    slug: str | None = Field(default=None, max_length=120)
    module_id: str = Field(default="generic", max_length=120)
    module_version: str = Field(default="1.0", max_length=40)
    description: str | None = None


class ProjectPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    status: str | None = None
    module_version: str | None = None


class DeviceCreate(BaseModel):
    id: str | None = Field(default=None, max_length=120)
    device_key: str = Field(min_length=1, max_length=120)
    # Firmware identity expected in telemetry payloads ("device_id" field,
    # e.g. "atmos-001"). Readings from any other firmware id on a shared
    # serial port are rejected and never count as device activity.
    firmware_device_id: str | None = Field(default=None, max_length=120)
    name: str = Field(min_length=1, max_length=200)
    hardware_platform: str | None = Field(default=None, max_length=120)
    firmware_version: str | None = Field(default=None, max_length=60)
    connectivity: str = Field(default="wifi_mqtt", max_length=60)
    protocol_version: int = 1
    capabilities: list[str] = Field(default_factory=list)


class DevicePatch(BaseModel):
    name: str | None = None
    firmware_device_id: str | None = None
    firmware_version: str | None = None
    connectivity: str | None = None
    capabilities: list[str] | None = None
    status: str | None = None

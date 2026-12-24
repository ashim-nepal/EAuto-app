from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=256)
    device_label: str | None = Field(default=None, max_length=120)
    device_id: str | None = Field(default=None, max_length=120)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class UserPublic(BaseModel):
    id: str
    email: str | None = None
    username: str | None = None
    display_name: str | None = None
    platform_role: str
    status: str
    must_change_password: bool = False
    password_changed_at: object | None = None
    created_at: object | None = None


class ChangePasswordRequest(BaseModel):
    """Triple-checked change (spec: re-check current, confirm new, policy)."""

    current_password: str = Field(min_length=1, max_length=256)
    confirm_current_password: str = Field(min_length=1, max_length=256, description="Re-entered current password — must match exactly")
    new_password: str = Field(min_length=12, max_length=256)
    confirm_new_password: str = Field(min_length=12, max_length=256, description="Re-entered new password — must match exactly")


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    session_expires_at: object | None = None
    session_id: str
    user: UserPublic


class SessionPublic(BaseModel):
    id: str
    device_label: str | None = None
    device_id: str | None = None
    created_at: object | None = None
    expires_at: object | None = None
    last_used_at: object | None = None
    ip_address: str | None = None
    current: bool = False

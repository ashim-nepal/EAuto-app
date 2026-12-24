from typing import Literal

from pydantic import BaseModel, Field


class UserCreate(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=256)
    display_name: str | None = None
    platform_role: Literal["super_admin", "admin", "user"] = "user"


class ResetPasswordRequest(BaseModel):
    """Super-admin reset: sets a temporary password; target must change it at next sign-in."""

    new_password: str = Field(min_length=12, max_length=256)
    confirm_new_password: str = Field(min_length=12, max_length=256)


class UserPatch(BaseModel):
    display_name: str | None = None
    platform_role: Literal["super_admin", "admin", "user"] | None = None
    status: Literal["active", "disabled"] | None = None


class AccessGrantUpsert(BaseModel):
    preset: str | None = Field(default=None, description="viewer | operator | project_admin")
    permissions: list[str] | None = None

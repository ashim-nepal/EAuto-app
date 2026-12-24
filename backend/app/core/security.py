"""Password hashing (Argon2id), JWT access tokens, opaque refresh tokens (spec §7)."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from passlib.context import CryptContext

from app.core.config import get_settings

_pwd = CryptContext(schemes=["argon2"], deprecated="auto")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    return _pwd.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _pwd.verify(password, password_hash)
    except Exception:
        return False


def password_policy_errors(password: str) -> list[str]:
    """Strict password policy, re-checked server-side on every set/change.

    Rules: >= 12 chars, upper + lower + digit + symbol.
    """
    errors: list[str] = []
    if len(password or "") < 12:
        errors.append("Password must be at least 12 characters long")
    if not any(c.isupper() for c in password):
        errors.append("Password must include an uppercase letter")
    if not any(c.islower() for c in password):
        errors.append("Password must include a lowercase letter")
    if not any(c.isdigit() for c in password):
        errors.append("Password must include a digit")
    if not any(not c.isalnum() for c in password):
        errors.append("Password must include a symbol (e.g. @ # ! $)")
    return errors


def hash_token(token: str) -> str:
    """SHA-256 hash of an opaque token, safe to store in the database."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_opaque_token() -> str:
    return secrets.token_urlsafe(32)


def new_public_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(8)}"


def create_access_token(user_id: str, session_id: str, platform_role: str) -> str:
    settings = get_settings()
    issued = now_utc()
    payload = {
        "sub": user_id,
        "sid": session_id,
        "role": platform_role,
        "type": "access",
        "iat": issued,
        "exp": issued + timedelta(minutes=settings.access_token_expire_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])

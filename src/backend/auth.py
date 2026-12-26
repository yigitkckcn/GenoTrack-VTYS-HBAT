"""JWT authentication, bcrypt password verification, and role dependencies."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from src.backend.errors import AppError

bearer_scheme = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    id: int
    lab_id: int
    email: str
    full_name: str
    role: str


def hash_password(plain_password: str) -> str:
    return bcrypt.hashpw(plain_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash or not password_hash.startswith("$2"):
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    user: CurrentUser,
    secret_key: str,
    expire_minutes: int,
) -> str:
    if not secret_key:
        raise RuntimeError("JWT_SECRET_KEY must be configured")
    now = datetime.now(UTC)
    payload = {
        "sub": str(user.id),
        "lab_id": user.lab_id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(minutes=expire_minutes),
    }
    return jwt.encode(payload, secret_key, algorithm="HS256")


def decode_access_token(token: str, secret_key: str) -> CurrentUser:
    if not secret_key:
        raise RuntimeError("JWT_SECRET_KEY must be configured")
    try:
        payload = jwt.decode(token, secret_key, algorithms=["HS256"])
        return CurrentUser(
            id=int(payload["sub"]),
            lab_id=int(payload["lab_id"]),
            email=str(payload["email"]),
            full_name=str(payload["full_name"]),
            role=str(payload["role"]),
        )
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
        raise AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token.") from exc


def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "UNAUTHORIZED", "Authentication credentials were not provided.")
    settings = request.app.state.settings
    return decode_access_token(credentials.credentials, settings.jwt_secret_key)


def require_roles(*allowed_roles: str) -> Callable[..., CurrentUser]:
    def dependency(current_user: Annotated[CurrentUser, Depends(get_current_user)]) -> CurrentUser:
        if current_user.role not in allowed_roles:
            raise AppError(403, "FORBIDDEN_ROLE", "Insufficient role privileges for this action.")
        return current_user

    return dependency

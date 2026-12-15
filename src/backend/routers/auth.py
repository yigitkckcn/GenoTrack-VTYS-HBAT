"""Authentication endpoints (/api/auth/login, /api/auth/me)."""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, Request
from src.backend.auth import CurrentUser, create_access_token, get_current_user, verify_password
from src.backend.db import get_db_conn
from src.backend.errors import AppError
from src.backend.schemas import LoginRequest, TokenResponse, UserResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    conn: Annotated[psycopg.Connection, Depends(get_db_conn)],
) -> TokenResponse:
    row = conn.execute(
        """
        SELECT id, lab_id, email, full_name, password_hash, role, is_active
        FROM users
        WHERE lower(email) = lower(%s)
        """,
        (payload.email.strip(),),
    ).fetchone()

    if row is None or not row["is_active"]:
        raise AppError(401, "UNAUTHORIZED", "Invalid email or password.")

    if not verify_password(payload.password, row["password_hash"]):
        raise AppError(401, "UNAUTHORIZED", "Invalid email or password.")

    user = CurrentUser(
        id=row["id"],
        lab_id=row["lab_id"],
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
    )
    settings = request.app.state.settings
    token = create_access_token(user, settings.jwt_secret_key, settings.jwt_expire_minutes)
    return TokenResponse(access_token=token, user=UserResponse(**user.model_dump()))


@router.get("/me", response_model=UserResponse)
def me(current_user: Annotated[CurrentUser, Depends(get_current_user)]) -> UserResponse:
    return UserResponse(**current_user.model_dump())

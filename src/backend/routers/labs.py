"""Laboratory management endpoints (/api/labs)."""

from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Query
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import LabCreate, LabResponse, LabUpdate, PaginatedResponse

router = APIRouter(prefix="/api/labs", tags=["labs"])

LAB_COLUMNS = "id, code, name, institution, city, is_active, created_at"


@router.get("", response_model=PaginatedResponse[LabResponse])
def list_labs(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[LabResponse]:
    params: list[Any] = []
    where_sql = "FROM labs"
    if q and q.strip():
        like = f"%{q.strip()}%"
        where_sql += " WHERE code ILIKE %s OR name ILIKE %s OR city ILIKE %s"
        params.extend([like, like, like])

    rows, pagination = fetch_paginated(
        conn, where_sql, LAB_COLUMNS, "id ASC", params, page, page_size
    )
    return PaginatedResponse(
        data=[LabResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.post("", response_model=LabResponse, status_code=201)
def create_lab(
    payload: LabCreate,
    _admin: Annotated[CurrentUser, Depends(require_roles("admin"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> LabResponse:
    row = conn.execute(
        f"""
        INSERT INTO labs (code, name, institution, city)
        VALUES (%s, %s, %s, %s)
        RETURNING {LAB_COLUMNS}
        """,
        (payload.code, payload.name, payload.institution, payload.city),
    ).fetchone()
    return LabResponse(**row)


@router.patch("/{lab_id}", response_model=LabResponse)
def update_lab(
    lab_id: int,
    payload: LabUpdate,
    _admin: Annotated[CurrentUser, Depends(require_roles("admin"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> LabResponse:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise AppError(422, "VALIDATION_ERROR", "At least one field must be provided.")

    allowed = ("code", "name", "institution", "city", "is_active")
    assignments = [f"{col} = %s" for col in allowed if col in updates]
    values = [updates[col] for col in allowed if col in updates]
    values.append(lab_id)

    row = conn.execute(
        f"UPDATE labs SET {', '.join(assignments)} WHERE id = %s RETURNING {LAB_COLUMNS}",
        values,
    ).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Laboratory not found.")
    return LabResponse(**row)

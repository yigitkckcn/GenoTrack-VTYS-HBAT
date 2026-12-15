"""Donor management endpoints with database-level masking for researchers."""

from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Query, Response
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import DonorCreate, DonorResponse, DonorUpdate, PaginatedResponse

router = APIRouter(prefix="/api/donors", tags=["donors"])

RAW_COLUMNS = (
    "id, external_code, full_name, email, birth_year, "
    "biological_sex, consent_status, created_at, FALSE AS is_masked"
)
MASKED_COLUMNS = (
    "id, masked_external_code AS external_code, masked_full_name AS full_name, "
    "masked_email AS email, birth_year, biological_sex, consent_status, "
    "created_at, TRUE AS is_masked"
)


def _should_mask(user: CurrentUser, masked_param: bool) -> bool:
    return user.role == "researcher" or masked_param


@router.get("", response_model=PaginatedResponse[DonorResponse])
def list_donors(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    q: Annotated[str | None, Query(max_length=100)] = None,
    masked: Annotated[bool, Query()] = False,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[DonorResponse]:
    use_masked = _should_mask(current_user, masked)
    table = "vw_masked_donors" if use_masked else "donors"
    cols = MASKED_COLUMNS if use_masked else RAW_COLUMNS
    search_cols = (
        ("masked_external_code", "masked_full_name")
        if use_masked
        else ("external_code", "full_name")
    )

    params: list[Any] = []
    where_sql = f"FROM {table}"
    if q and q.strip():
        like = f"%{q.strip()}%"
        where_sql += f" WHERE {search_cols[0]} ILIKE %s OR {search_cols[1]} ILIKE %s"
        params.extend([like, like])

    rows, pagination = fetch_paginated(conn, where_sql, cols, "id ASC", params, page, page_size)
    return PaginatedResponse(
        data=[DonorResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.get("/{donor_id}", response_model=DonorResponse)
def get_donor(
    donor_id: int,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    masked: Annotated[bool, Query()] = False,
) -> DonorResponse:
    use_masked = _should_mask(current_user, masked)
    table = "vw_masked_donors" if use_masked else "donors"
    cols = MASKED_COLUMNS if use_masked else RAW_COLUMNS
    row = conn.execute(f"SELECT {cols} FROM {table} WHERE id = %s", (donor_id,)).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Donor not found.")
    return DonorResponse(**row)


@router.post("", response_model=DonorResponse, status_code=201)
def create_donor(
    payload: DonorCreate,
    _user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> DonorResponse:
    row = conn.execute(
        f"""
        INSERT INTO donors (
            external_code, full_name, email, birth_year, biological_sex, consent_status
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING {RAW_COLUMNS}
        """,
        (
            payload.external_code,
            payload.full_name,
            payload.email,
            payload.birth_year,
            payload.biological_sex,
            payload.consent_status,
        ),
    ).fetchone()
    return DonorResponse(**row)


@router.patch("/{donor_id}", response_model=DonorResponse)
def update_donor(
    donor_id: int,
    payload: DonorUpdate,
    _user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> DonorResponse:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise AppError(422, "VALIDATION_ERROR", "At least one field must be provided.")

    allowed = ("full_name", "email", "birth_year", "biological_sex", "consent_status")
    assignments = [f"{col} = %s" for col in allowed if col in updates]
    values = [updates[col] for col in allowed if col in updates]
    values.append(donor_id)

    row = conn.execute(
        f"UPDATE donors SET {', '.join(assignments)} WHERE id = %s RETURNING {RAW_COLUMNS}",
        values,
    ).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Donor not found.")
    return DonorResponse(**row)


@router.delete("/{donor_id}", status_code=204)
def delete_donor(
    donor_id: int,
    _admin: Annotated[CurrentUser, Depends(require_roles("admin"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> Response:
    row = conn.execute("DELETE FROM donors WHERE id = %s RETURNING id", (donor_id,)).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Donor not found.")
    return Response(status_code=204)

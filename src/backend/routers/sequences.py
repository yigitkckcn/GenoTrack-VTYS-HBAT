"""DNA sequence queries, motif search, creation, and QC finalization SP."""

from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Query
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import (
    FinalizeQcRequest,
    FinalizeQcResponse,
    PaginatedResponse,
    QcStatus,
    SequenceCreate,
    SequenceResponse,
    validate_motif,
)

router = APIRouter(prefix="/api/sequences", tags=["sequences"])

SEQ_COLUMNS = (
    "id, sample_id, fasta_header, raw_sequence, sequence_length, "
    "gc_content, qc_status, qc_notes, created_at, reviewed_at"
)


@router.get("", response_model=PaginatedResponse[SequenceResponse])
def list_sequences(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    sample_id: Annotated[int | None, Query(gt=0)] = None,
    qc_status: Annotated[QcStatus | None, Query()] = None,
    motif: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[SequenceResponse]:
    clauses: list[str] = []
    params: list[Any] = []
    if sample_id is not None:
        clauses.append("sample_id = %s")
        params.append(sample_id)
    if qc_status is not None:
        clauses.append("qc_status = %s")
        params.append(qc_status)
    if motif is not None and motif.strip():
        try:
            clean_motif = validate_motif(motif)
        except ValueError as exc:
            raise AppError(422, "INVALID_DNA_SEQUENCE", str(exc)) from exc
        clauses.append("raw_sequence LIKE %s")
        params.append(f"%{clean_motif}%")

    where_sql = "FROM sequences"
    if clauses:
        where_sql += " WHERE " + " AND ".join(clauses)

    rows, pagination = fetch_paginated(
        conn, where_sql, SEQ_COLUMNS, "created_at DESC, id DESC", params, page, page_size
    )
    return PaginatedResponse(
        data=[SequenceResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.get("/{sequence_id}", response_model=SequenceResponse)
def get_sequence(
    sequence_id: int,
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> SequenceResponse:
    row = conn.execute(
        f"SELECT {SEQ_COLUMNS} FROM sequences WHERE id = %s",
        (sequence_id,),
    ).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Sequence not found.")
    return SequenceResponse(**row)


@router.post("", response_model=SequenceResponse, status_code=201)
def create_sequence(
    payload: SequenceCreate,
    _user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> SequenceResponse:
    row = conn.execute(
        f"""
        INSERT INTO sequences (sample_id, fasta_header, raw_sequence, gc_content)
        VALUES (%s, %s, %s, fn_calculate_gc_content(%s))
        RETURNING {SEQ_COLUMNS}
        """,
        (payload.sample_id, payload.fasta_header, payload.raw_sequence, payload.raw_sequence),
    ).fetchone()
    return SequenceResponse(**row)


@router.patch("/{sequence_id}/qc", response_model=FinalizeQcResponse)
def finalize_qc_review(
    sequence_id: int,
    payload: FinalizeQcRequest,
    current_user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> FinalizeQcResponse:
    res = conn.execute(
        "CALL sp_finalize_qc_review(%s, %s, %s, %s, NULL)",
        (sequence_id, current_user.id, payload.qc_status, payload.qc_notes),
    ).fetchone()
    return FinalizeQcResponse(
        sequence_id=sequence_id,
        qc_status=payload.qc_status,
        qc_notes=payload.qc_notes,
        updated_jobs=int(res["out_updated_jobs"]),
    )

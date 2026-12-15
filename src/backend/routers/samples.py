"""Biological sample endpoints including atomic stored-procedure registration."""

from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Query, Response
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import (
    PaginatedResponse,
    QcStatus,
    RegisterSampleWithSequenceRequest,
    RegisterSampleWithSequenceResponse,
    SampleCreate,
    SampleDetailResponse,
    SampleResponse,
    SampleSummaryResponse,
    SampleType,
    SequenceResponse,
)

router = APIRouter(prefix="/api/samples", tags=["samples"])

SUMMARY_COLUMNS = (
    "sample_id, accession_code, sample_type, collected_at, lab_id, lab_code, lab_name, "
    "donor_id, masked_donor_name, sequence_id, fasta_header, sequence_length, "
    "gc_content, qc_status, reviewed_at, variant_count"
)


@router.get("", response_model=PaginatedResponse[SampleSummaryResponse])
def list_samples(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    lab_id: Annotated[int | None, Query(gt=0)] = None,
    donor_id: Annotated[int | None, Query(gt=0)] = None,
    sample_type: Annotated[SampleType | None, Query()] = None,
    qc_status: Annotated[QcStatus | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[SampleSummaryResponse]:
    clauses: list[str] = []
    params: list[Any] = []
    if lab_id is not None:
        clauses.append("lab_id = %s")
        params.append(lab_id)
    if donor_id is not None:
        clauses.append("donor_id = %s")
        params.append(donor_id)
    if sample_type is not None:
        clauses.append("sample_type = %s")
        params.append(sample_type)
    if qc_status is not None:
        clauses.append("qc_status = %s")
        params.append(qc_status)
    if q and q.strip():
        clauses.append("accession_code ILIKE %s")
        params.append(f"%{q.strip()}%")

    where_sql = "FROM vw_sample_sequence_summary"
    if clauses:
        where_sql += " WHERE " + " AND ".join(clauses)

    rows, pagination = fetch_paginated(
        conn,
        where_sql,
        SUMMARY_COLUMNS,
        "collected_at DESC, sample_id DESC",
        params,
        page,
        page_size,
    )
    return PaginatedResponse(
        data=[SampleSummaryResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.get("/{sample_id}", response_model=SampleDetailResponse)
def get_sample(
    sample_id: int,
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> SampleDetailResponse:
    sample_row = conn.execute(
        """
        SELECT s.id, s.accession_code, s.lab_id, s.donor_id, s.collected_by_user_id,
               s.sample_type, s.collected_at, s.notes, s.created_at,
               md.masked_full_name AS masked_donor_name
        FROM samples AS s
        JOIN vw_masked_donors AS md ON md.id = s.donor_id
        WHERE s.id = %s
        """,
        (sample_id,),
    ).fetchone()
    if sample_row is None:
        raise AppError(404, "NOT_FOUND", "Sample not found.")

    seq_rows = conn.execute(
        """
        SELECT id, sample_id, fasta_header, raw_sequence, sequence_length,
               gc_content, qc_status, qc_notes, created_at, reviewed_at
        FROM sequences
        WHERE sample_id = %s
        ORDER BY id ASC
        """,
        (sample_id,),
    ).fetchall()

    return SampleDetailResponse(
        **sample_row,
        sequences=[SequenceResponse(**seq) for seq in seq_rows],
    )


@router.post("", response_model=SampleResponse, status_code=201)
def create_sample(
    payload: SampleCreate,
    current_user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> SampleResponse:
    row = conn.execute(
        """
        INSERT INTO samples (
            accession_code, lab_id, donor_id, collected_by_user_id, sample_type, notes
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id, accession_code, lab_id, donor_id, collected_by_user_id,
                  sample_type, collected_at, notes, created_at
        """,
        (
            payload.accession_code,
            payload.lab_id,
            payload.donor_id,
            current_user.id,
            payload.sample_type,
            payload.notes,
        ),
    ).fetchone()
    return SampleResponse(**row)


@router.post(
    "/register-with-sequence",
    response_model=RegisterSampleWithSequenceResponse,
    status_code=201,
)
def register_sample_with_sequence(
    payload: RegisterSampleWithSequenceRequest,
    current_user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> RegisterSampleWithSequenceResponse:
    res = conn.execute(
        """
        CALL sp_register_sample_with_sequence(
            %s, %s, %s, %s, %s, %s, %s, %s,
            NULL, NULL, NULL, NULL
        )
        """,
        (
            payload.accession_code,
            payload.lab_id,
            payload.donor_id,
            current_user.id,
            payload.raw_sequence,
            payload.sample_type,
            payload.fasta_header,
            payload.notes,
        ),
    ).fetchone()
    return RegisterSampleWithSequenceResponse(
        sample_id=res["out_sample_id"],
        sequence_id=res["out_sequence_id"],
        job_id=res["out_job_id"],
        gc_content=float(res["out_gc_content"]),
        accession_code=payload.accession_code,
        qc_status="PENDING",
    )


@router.delete("/{sample_id}", status_code=204)
def delete_sample(
    sample_id: int,
    _admin: Annotated[CurrentUser, Depends(require_roles("admin"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> Response:
    row = conn.execute("DELETE FROM samples WHERE id = %s RETURNING id", (sample_id,)).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Sample not found.")
    return Response(status_code=204)

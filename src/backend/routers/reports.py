"""Analysis jobs and PostgreSQL view-backed dashboard reports."""

from typing import Annotated, Any, Literal

import psycopg
from fastapi import APIRouter, Depends, Query
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import (
    AnalysisJobCreate,
    AnalysisJobResponse,
    FailedQcSampleRow,
    JobType,
    LabActivityReportRow,
    PaginatedResponse,
    VariantRiskReportRow,
)

router = APIRouter(tags=["analysis-jobs-and-reports"])

JOB_COLUMNS = (
    "id, sequence_id, requested_by_user_id, reviewed_by_user_id, "
    "job_type, status, result_summary, created_at, completed_at"
)


@router.get("/api/analysis-jobs", response_model=PaginatedResponse[AnalysisJobResponse])
def list_analysis_jobs(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    sequence_id: Annotated[int | None, Query(gt=0)] = None,
    status: Annotated[
        Literal["PENDING", "RUNNING", "COMPLETED", "FAILED"] | None, Query()
    ] = None,
    job_type: Annotated[JobType | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[AnalysisJobResponse]:
    clauses: list[str] = []
    params: list[Any] = []
    if sequence_id is not None:
        clauses.append("sequence_id = %s")
        params.append(sequence_id)
    if status is not None:
        clauses.append("status = %s")
        params.append(status)
    if job_type is not None:
        clauses.append("job_type = %s")
        params.append(job_type)

    where_sql = "FROM analysis_jobs"
    if clauses:
        where_sql += " WHERE " + " AND ".join(clauses)

    rows, pagination = fetch_paginated(
        conn, where_sql, JOB_COLUMNS, "created_at DESC, id DESC", params, page, page_size
    )
    return PaginatedResponse(
        data=[AnalysisJobResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.post("/api/analysis-jobs", response_model=AnalysisJobResponse, status_code=201)
def create_analysis_job(
    payload: AnalysisJobCreate,
    current_user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> AnalysisJobResponse:
    seq_row = conn.execute(
        "SELECT id, raw_sequence, gc_content FROM sequences WHERE id = %s",
        (payload.sequence_id,),
    ).fetchone()
    if seq_row is None:
        raise AppError(404, "NOT_FOUND", "Sequence not found.")

    if payload.job_type == "QC_AND_GC":
        summary = f"GC content verified at {seq_row['gc_content']}%"
    elif payload.job_type == "MOTIF_SCAN":
        assert payload.motif is not None
        hits = str(seq_row["raw_sequence"]).count(payload.motif)
        summary = f"Motif {payload.motif} matched {hits} time(s)"
    else:
        cnt_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM variants WHERE sequence_id = %s",
            (payload.sequence_id,),
        ).fetchone()
        summary = f"Variant summary: {int(cnt_row['cnt'])} recorded variant(s)"

    job = conn.execute(
        f"""
        INSERT INTO analysis_jobs (
            sequence_id, requested_by_user_id, reviewed_by_user_id,
            job_type, status, result_summary, completed_at
        )
        VALUES (%s, %s, %s, %s, 'COMPLETED', %s, now())
        RETURNING {JOB_COLUMNS}
        """,
        (payload.sequence_id, current_user.id, current_user.id, payload.job_type, summary),
    ).fetchone()
    return AnalysisJobResponse(**job)


@router.get("/api/reports/lab-activity", response_model=list[LabActivityReportRow])
def report_lab_activity(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> list[LabActivityReportRow]:
    rows = conn.execute(
        """
        SELECT lab_id, lab_code, lab_name, city, total_samples, total_sequences,
               passed_qc_count, failed_qc_count, pending_qc_count, avg_gc_content,
               open_analysis_jobs, latest_sample_at
        FROM vw_lab_activity_dashboard
        ORDER BY total_samples DESC, lab_id ASC
        """
    ).fetchall()
    return [LabActivityReportRow(**row) for row in rows]


@router.get("/api/reports/variant-risk", response_model=list[VariantRiskReportRow])
def report_variant_risk(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> list[VariantRiskReportRow]:
    rows = conn.execute(
        """
        SELECT gene_symbol, chromosome, total_variants, pathogenic_count,
               likely_pathogenic_count, avg_risk_score, max_risk_score,
               affected_sample_count, latest_detected_at
        FROM vw_variant_risk_report
        ORDER BY max_risk_score DESC, total_variants DESC
        """
    ).fetchall()
    return [VariantRiskReportRow(**row) for row in rows]


@router.get("/api/reports/failed-qc", response_model=list[FailedQcSampleRow])
def report_failed_qc(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> list[FailedQcSampleRow]:
    rows = conn.execute(
        """
        SELECT sequence_id, sample_id, accession_code, lab_code, lab_name,
               masked_donor_name, sequence_length, gc_content, qc_status,
               qc_notes, reviewed_at, collected_at
        FROM vw_failed_qc_samples
        ORDER BY reviewed_at DESC NULLS LAST, sequence_id DESC
        """
    ).fetchall()
    return [FailedQcSampleRow(**row) for row in rows]

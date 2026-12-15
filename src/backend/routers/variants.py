"""Genetic variant search (composite-indexed) and management endpoints."""

from typing import Annotated, Any

import psycopg
from fastapi import APIRouter, Depends, Query, Response
from src.backend.auth import CurrentUser, get_current_user, require_roles
from src.backend.db import fetch_paginated, get_role_db
from src.backend.errors import AppError
from src.backend.schemas import (
    ClinicalSignificance,
    PaginatedResponse,
    VariantCreate,
    VariantResponse,
    VariantUpdate,
    validate_motif,
)

router = APIRouter(prefix="/api/variants", tags=["variants"])

VARIANT_COLUMNS = (
    "v.id, v.sequence_id, v.gene_symbol, v.chromosome, v.position, "
    "v.ref_allele, v.alt_allele, v.clinical_significance, v.risk_score, v.detected_at"
)


@router.get("", response_model=PaginatedResponse[VariantResponse])
def list_variants(
    _user: Annotated[CurrentUser, Depends(get_current_user)],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
    gene_symbol: Annotated[str | None, Query(max_length=64)] = None,
    chromosome: Annotated[str | None, Query(max_length=16)] = None,
    position: Annotated[int | None, Query(gt=0)] = None,
    position_min: Annotated[int | None, Query(gt=0)] = None,
    position_max: Annotated[int | None, Query(gt=0)] = None,
    clinical_significance: Annotated[ClinicalSignificance | None, Query()] = None,
    sequence_id: Annotated[int | None, Query(gt=0)] = None,
    motif: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PaginatedResponse[VariantResponse]:
    clauses: list[str] = []
    params: list[Any] = []
    join_sql = ""

    if gene_symbol and gene_symbol.strip():
        clauses.append("v.gene_symbol = upper(%s)")
        params.append(gene_symbol.strip())
    if chromosome and chromosome.strip():
        clauses.append("v.chromosome = %s")
        params.append(chromosome.strip())
    if position is not None:
        clauses.append("v.position = %s")
        params.append(position)
    if position_min is not None:
        clauses.append("v.position >= %s")
        params.append(position_min)
    if position_max is not None:
        clauses.append("v.position <= %s")
        params.append(position_max)
    if clinical_significance is not None:
        clauses.append("v.clinical_significance = %s")
        params.append(clinical_significance)
    if sequence_id is not None:
        clauses.append("v.sequence_id = %s")
        params.append(sequence_id)
    if motif is not None and motif.strip():
        try:
            clean_motif = validate_motif(motif)
        except ValueError as exc:
            raise AppError(422, "INVALID_DNA_SEQUENCE", str(exc)) from exc
        join_sql = " JOIN sequences AS seq ON seq.id = v.sequence_id"
        clauses.append("seq.raw_sequence LIKE %s")
        params.append(f"%{clean_motif}%")

    from_where = f"FROM variants AS v{join_sql}"
    if clauses:
        from_where += " WHERE " + " AND ".join(clauses)

    rows, pagination = fetch_paginated(
        conn,
        from_where,
        VARIANT_COLUMNS,
        "v.gene_symbol ASC, v.chromosome ASC, v.position ASC",
        params,
        page,
        page_size,
    )
    return PaginatedResponse(
        data=[VariantResponse(**row) for row in rows],
        pagination=pagination,
    )


@router.post("", response_model=VariantResponse, status_code=201)
def create_variant(
    payload: VariantCreate,
    _user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> VariantResponse:
    row = conn.execute(
        """
        INSERT INTO variants (
            sequence_id, gene_symbol, chromosome, position,
            ref_allele, alt_allele, clinical_significance, risk_score
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id, sequence_id, gene_symbol, chromosome, position,
                  ref_allele, alt_allele, clinical_significance, risk_score, detected_at
        """,
        (
            payload.sequence_id,
            payload.gene_symbol,
            payload.chromosome,
            payload.position,
            payload.ref_allele,
            payload.alt_allele,
            payload.clinical_significance,
            payload.risk_score,
        ),
    ).fetchone()
    return VariantResponse(**row)


@router.patch("/{variant_id}", response_model=VariantResponse)
def update_variant(
    variant_id: int,
    payload: VariantUpdate,
    _user: Annotated[CurrentUser, Depends(require_roles("admin", "lab_tech"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> VariantResponse:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise AppError(422, "VALIDATION_ERROR", "At least one field must be provided.")

    allowed = ("gene_symbol", "clinical_significance", "risk_score")
    assignments = [f"{col} = %s" for col in allowed if col in updates]
    values = [updates[col] for col in allowed if col in updates]
    values.append(variant_id)

    row = conn.execute(
        f"""
        UPDATE variants
        SET {', '.join(assignments)}
        WHERE id = %s
        RETURNING id, sequence_id, gene_symbol, chromosome, position,
                  ref_allele, alt_allele, clinical_significance, risk_score, detected_at
        """,
        values,
    ).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Variant not found.")
    return VariantResponse(**row)


@router.delete("/{variant_id}", status_code=204)
def delete_variant(
    variant_id: int,
    _admin: Annotated[CurrentUser, Depends(require_roles("admin"))],
    conn: Annotated[psycopg.Connection, Depends(get_role_db)],
) -> Response:
    row = conn.execute("DELETE FROM variants WHERE id = %s RETURNING id", (variant_id,)).fetchone()
    if row is None:
        raise AppError(404, "NOT_FOUND", "Variant not found.")
    return Response(status_code=204)

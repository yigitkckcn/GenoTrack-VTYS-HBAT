"""Unified API error model and PostgreSQL SQLSTATE exception handlers."""

import logging
from typing import Any

import psycopg
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Domain or boundary error serialized using the standard error envelope."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def error_payload(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details}}


def map_pg_error(exc: psycopg.Error) -> AppError:
    sqlstate = getattr(exc, "sqlstate", None)
    diag = getattr(exc, "diag", None)
    constraint = getattr(diag, "constraint_name", None) if diag else None

    if sqlstate in {"22023", "23514"}:
        code = "INVALID_DNA_SEQUENCE" if sqlstate == "22023" else "CONSTRAINT_VIOLATION"
        return AppError(422, code, str(exc).split("\n")[0], {"constraint": constraint})
    if sqlstate == "23505":
        return AppError(409, "CONFLICT", "Resource already exists.", {"constraint": constraint})
    if sqlstate == "23503":
        return AppError(
            409,
            "REFERENCE_CONFLICT",
            "Operation blocked by related records or missing reference.",
            {"constraint": constraint},
        )
    if sqlstate == "42501":
        return AppError(403, "FORBIDDEN_ROLE", "Database role lacks privilege for this operation.")
    if sqlstate == "P0002":
        return AppError(404, "NOT_FOUND", "Requested resource was not found.")

    logger.exception("Unhandled PostgreSQL error (sqlstate=%s)", sqlstate, exc_info=exc)
    return AppError(500, "DATABASE_ERROR", "An unexpected database error occurred.")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=error_payload(exc.code, exc.message, exc.details),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = exc.errors()
        dna_fields = {"raw_sequence", "motif", "ref_allele", "alt_allele"}
        is_dna_error = any(
            bool(dna_fields.intersection(str(part) for part in err.get("loc", ())))
            for err in errors
        )
        code = "INVALID_DNA_SEQUENCE" if is_dna_error else "VALIDATION_ERROR"
        return JSONResponse(
            status_code=422,
            content=error_payload(
                code,
                "Request validation failed.",
                jsonable_encoder(errors, custom_encoder={Exception: str}),
            ),
        )

    @app.exception_handler(psycopg.Error)
    async def handle_pg_error(_request: Request, exc: psycopg.Error) -> JSONResponse:
        mapped = map_pg_error(exc)
        return JSONResponse(
            status_code=mapped.status_code,
            content=error_payload(mapped.code, mapped.message, mapped.details),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=error_payload("INTERNAL_ERROR", "An internal server error occurred."),
        )

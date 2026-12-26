"""FastAPI application factory, lifespan management, error logging, and /health endpoint."""

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import psycopg
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from src.backend.config import Settings
from src.backend.db import apply_sql_files, create_pool, sync_demo_user_passwords
from src.backend.errors import AppError, register_exception_handlers
from src.backend.routers import (
    auth as auth_router,
)
from src.backend.routers import (
    donors as donors_router,
)
from src.backend.routers import (
    labs as labs_router,
)
from src.backend.routers import (
    reports as reports_router,
)
from src.backend.routers import (
    samples as samples_router,
)
from src.backend.routers import (
    sequences as sequences_router,
)
from src.backend.routers import (
    variants as variants_router,
)
from src.backend.schemas import HealthResponse

logger = logging.getLogger("genotrack.http")


def configure_logging() -> None:
    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(name)s %(message)s",
        )


def create_app(settings: Settings | None = None) -> FastAPI:
    configure_logging()
    resolved_settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        pool = create_pool(resolved_settings.database_url)
        pool.open(wait=True)
        app.state.pool = pool
        if resolved_settings.auto_init_db:
            with pool.connection() as conn:
                apply_sql_files(conn)
        if resolved_settings.seed_demo_password:
            with pool.connection() as conn:
                with conn.transaction():
                    has_users = conn.execute("SELECT to_regclass('public.users') AS tbl").fetchone()
                if has_users and has_users["tbl"] is not None:
                    sync_demo_user_passwords(conn, resolved_settings.seed_demo_password)
        try:
            yield
        finally:
            pool.close()

    app = FastAPI(
        title="GenoTrack API",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def log_error_responses(request: Request, call_next) -> Response:  # type: ignore[no-untyped-def]
        started = time.perf_counter()
        response = await call_next(request)
        if response.status_code >= 400:
            duration_ms = (time.perf_counter() - started) * 1000.0
            logger.warning(
                "http_error method=%s path=%s status=%s duration_ms=%.1f",
                request.method,
                request.url.path,
                response.status_code,
                duration_ms,
            )
        return response

    register_exception_handlers(app)

    @app.get("/health", response_model=HealthResponse, tags=["health"])
    def health_check(request: Request) -> JSONResponse:
        pool = getattr(request.app.state, "pool", None)
        if pool is None:
            return JSONResponse(
                status_code=503,
                content={"status": "error", "database": "disconnected"},
            )
        try:
            with pool.connection() as conn:
                conn.execute("SELECT 1").fetchone()
            return JSONResponse(
                status_code=200,
                content={"status": "ok", "database": "connected"},
            )
        except psycopg.Error:
            return JSONResponse(
                status_code=503,
                content={"status": "error", "database": "disconnected"},
            )

    app.include_router(auth_router.router)
    app.include_router(labs_router.router)
    app.include_router(donors_router.router)
    app.include_router(samples_router.router)
    app.include_router(sequences_router.router)
    app.include_router(variants_router.router)
    app.include_router(reports_router.router)

    static_root = Path(resolved_settings.static_dir).resolve()
    index_file = static_root / "index.html"
    if static_root.is_dir() and index_file.is_file():
        assets_dir = static_root / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="static-assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa_fallback(full_path: str) -> FileResponse:
            if full_path == "api" or full_path.startswith("api/") or full_path == "health":
                raise AppError(404, "NOT_FOUND", "Endpoint not found.")
            candidate = (static_root / full_path).resolve()
            if full_path and candidate.is_relative_to(static_root) and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(index_file)

    return app


app = create_app()

"""PostgreSQL connection pool, idempotent SQL runner, and transaction-scoped RBAC."""

import re
from collections.abc import Generator
from pathlib import Path
from typing import Annotated, Any

import bcrypt
import psycopg
from fastapi import Depends, Request
from psycopg import sql
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from src.backend.auth import CurrentUser, get_current_user
from src.backend.errors import AppError
from src.backend.schemas import PaginationMeta, build_pagination

DB_DIR = Path(__file__).resolve().parent.parent / "db"
SQL_SCRIPT_PATTERN = re.compile(r"^\d{2}_.*\.sql$")

ROLE_MAP: dict[str, str] = {
    "admin": "genotrack_admin",
    "lab_tech": "genotrack_lab_tech",
    "researcher": "genotrack_researcher",
}

DEMO_USER_EMAILS = (
    "admin@genotrack.local",
    "tech@genotrack.local",
    "researcher@genotrack.local",
)


def create_pool(database_url: str) -> ConnectionPool:
    if not database_url:
        raise RuntimeError("DATABASE_URL must be configured")
    return ConnectionPool(
        conninfo=database_url,
        min_size=1,
        max_size=10,
        max_idle=180,
        check=ConnectionPool.check_connection,
        open=False,
        kwargs={"row_factory": dict_row},
    )


def apply_sql_files(conn: psycopg.Connection, db_dir: Path = DB_DIR) -> list[str]:
    """Execute numbered idempotent SQL scripts (01..07), skipping performance_queries.sql."""
    scripts = sorted(
        path for path in db_dir.iterdir() if path.is_file() and SQL_SCRIPT_PATTERN.match(path.name)
    )
    applied: list[str] = []
    for script in scripts:
        sql_text = script.read_text(encoding="utf-8")
        with conn.transaction():
            conn.execute(sql_text)
        applied.append(script.name)
    return applied


def sync_demo_user_passwords(conn: psycopg.Connection, plain_password: str) -> int:
    """Populate bcrypt hashes for seeded demo users when SEED_DEMO_PASSWORD is supplied."""
    if not plain_password:
        return 0
    hashed = bcrypt.hashpw(plain_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    with conn.transaction():
        cur = conn.execute(
            "UPDATE users SET password_hash = %s WHERE email = ANY(%s)",
            (hashed, list(DEMO_USER_EMAILS)),
        )
        return cur.rowcount


def _get_pool(request: Request) -> ConnectionPool:
    pool: ConnectionPool | None = getattr(request.app.state, "pool", None)
    if pool is None:
        raise AppError(503, "DATABASE_UNAVAILABLE", "Database connection pool is not initialized.")
    return pool


def get_db_conn(request: Request) -> Generator[psycopg.Connection, None, None]:
    """Transaction-scoped connection without role switching (health/login)."""
    pool = _get_pool(request)
    with pool.connection() as conn, conn.transaction():
        yield conn


def get_role_db(
    request: Request,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> Generator[psycopg.Connection, None, None]:
    """Transaction-scoped connection enforcing PostgreSQL SET LOCAL ROLE."""
    pg_role = ROLE_MAP.get(current_user.role)
    if pg_role is None:
        raise AppError(403, "FORBIDDEN_ROLE", "Unknown user role.")

    pool = _get_pool(request)
    enforcement = request.app.state.settings.db_role_enforcement
    with pool.connection() as conn, conn.transaction():
        if enforcement == "strict":
            conn.execute(sql.SQL("SET LOCAL ROLE {}").format(sql.Identifier(pg_role)))
        yield conn


def fetch_paginated(
    conn: psycopg.Connection,
    from_where_sql: str,
    select_columns: str,
    order_by: str,
    params: list[Any],
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], PaginationMeta]:
    """Execute count + paginated query using static SQL structure and bound params."""
    count_row = conn.execute(f"SELECT COUNT(*) AS total {from_where_sql}", params).fetchone()
    total_items = int(count_row["total"]) if count_row else 0
    offset = (page - 1) * page_size
    rows = conn.execute(
        f"SELECT {select_columns} {from_where_sql} ORDER BY {order_by} LIMIT %s OFFSET %s",
        [*params, page_size, offset],
    ).fetchall()
    return rows, build_pagination(page, page_size, total_items)

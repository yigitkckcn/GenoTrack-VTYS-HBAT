"""Shared pytest fixtures for GenoTrack database and API tests."""

import os
from collections.abc import Generator

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row
from src.backend.config import Settings
from src.backend.db import apply_sql_files, sync_demo_user_passwords
from src.backend.main import create_app

DEMO_TEST_PASSWORD = os.getenv("SEED_DEMO_PASSWORD") or "TestDemoPass123!"
TEST_JWT_SECRET = os.getenv("JWT_SECRET_KEY") or "test-secret-key-at-least-32-chars-long"


def get_test_database_url() -> str:
    url = os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL or DATABASE_URL is required for DB integration tests.")
    return url


@pytest.fixture(scope="session")
def test_settings() -> Settings:
    return Settings(
        database_url=get_test_database_url(),
        jwt_secret_key=TEST_JWT_SECRET,
        jwt_expire_minutes=60,
        db_role_enforcement="strict",
        seed_demo_password=DEMO_TEST_PASSWORD,
    )


@pytest.fixture(scope="session")
def initialized_db(test_settings: Settings) -> str:
    with psycopg.connect(test_settings.database_url, row_factory=dict_row) as conn:
        apply_sql_files(conn)
        sync_demo_user_passwords(conn, DEMO_TEST_PASSWORD)
    return test_settings.database_url


@pytest.fixture(scope="session")
def client(
    test_settings: Settings,
    initialized_db: str,
) -> Generator[TestClient, None, None]:
    app = create_app(test_settings)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def db_conn(initialized_db: str) -> Generator[psycopg.Connection, None, None]:
    with psycopg.connect(initialized_db, row_factory=dict_row) as conn:
        yield conn
        conn.rollback()


def _login_headers(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": DEMO_TEST_PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def admin_headers(client: TestClient) -> dict[str, str]:
    return _login_headers(client, "admin@genotrack.local")


@pytest.fixture(scope="session")
def lab_tech_headers(client: TestClient) -> dict[str, str]:
    return _login_headers(client, "tech@genotrack.local")


@pytest.fixture(scope="session")
def researcher_headers(client: TestClient) -> dict[str, str]:
    return _login_headers(client, "researcher@genotrack.local")

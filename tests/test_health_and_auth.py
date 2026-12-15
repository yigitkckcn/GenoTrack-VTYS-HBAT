"""Phase 1 tests for /health and /api/auth/* endpoints."""

import pytest
from fastapi.testclient import TestClient
from tests.conftest import DEMO_TEST_PASSWORD


def test_health_endpoint(client: TestClient) -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "connected"}


@pytest.mark.parametrize(
    ("email", "expected_role"),
    [
        ("admin@genotrack.local", "admin"),
        ("tech@genotrack.local", "lab_tech"),
        ("researcher@genotrack.local", "researcher"),
    ],
)
def test_login_success_all_roles(
    client: TestClient,
    email: str,
    expected_role: str,
) -> None:
    resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": DEMO_TEST_PASSWORD},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["email"] == email
    assert body["user"]["role"] == expected_role


def test_login_invalid_credentials_returns_401(client: TestClient) -> None:
    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "admin@genotrack.local", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json() == {
        "error": {
            "code": "UNAUTHORIZED",
            "message": "Invalid email or password.",
            "details": None,
        }
    }

    missing_user = client.post(
        "/api/auth/login",
        json={"email": "nobody@genotrack.local", "password": DEMO_TEST_PASSWORD},
    )
    assert missing_user.status_code == 401
    assert missing_user.json()["error"]["code"] == "UNAUTHORIZED"


def test_auth_me_with_and_without_token(
    client: TestClient,
    admin_headers: dict[str, str],
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    assert client.get("/api/auth/me").status_code == 401
    bad_auth = client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"})
    assert bad_auth.status_code == 401

    for headers, role in [
        (admin_headers, "admin"),
        (lab_tech_headers, "lab_tech"),
        (researcher_headers, "researcher"),
    ]:
        resp = client.get("/api/auth/me", headers=headers)
        assert resp.status_code == 200
        assert resp.json()["role"] == role

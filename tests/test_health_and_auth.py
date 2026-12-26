"""Phase 1 tests for /health and /api/auth/* endpoints."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from src.backend.config import Settings
from src.backend.main import create_app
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


def test_spa_fallback_and_api_404_guard(tmp_path: Path, test_settings: Settings) -> None:
    (tmp_path / "index.html").write_text("<!doctype html><html><body>GenoTrack</body></html>")
    (tmp_path / "favicon.svg").write_text("<svg></svg>")
    spa_settings = test_settings.model_copy(update={"static_dir": str(tmp_path)})
    spa_app = create_app(spa_settings)

    with TestClient(spa_app) as spa_client:
        root_resp = spa_client.get("/")
        assert root_resp.status_code == 200
        assert "GenoTrack" in root_resp.text

        route_resp = spa_client.get("/samples")
        assert route_resp.status_code == 200
        assert "GenoTrack" in route_resp.text

        asset_resp = spa_client.get("/favicon.svg")
        assert asset_resp.status_code == 200
        assert "<svg>" in asset_resp.text

        api_404 = spa_client.get("/api/does-not-exist")
        assert api_404.status_code == 404
        assert api_404.json()["error"]["code"] == "NOT_FOUND"


def test_auto_init_db_lifespan(test_settings: Settings) -> None:
    auto_settings = test_settings.model_copy(update={"auto_init_db": True})
    auto_app = create_app(auto_settings)

    with TestClient(auto_app) as auto_client:
        resp = auto_client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok", "database": "connected"}

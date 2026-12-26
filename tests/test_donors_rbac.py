"""Phase 2 tests for /api/labs and /api/donors masking & RBAC."""

import uuid

from fastapi.testclient import TestClient


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def test_labs_list_create_update_and_rbac(
    client: TestClient,
    admin_headers: dict[str, str],
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    list_resp = client.get("/api/labs", headers=researcher_headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()["data"]) >= 3

    code = _uid("LAB-TST")
    assert (
        client.post(
            "/api/labs",
            json={"code": code, "name": "Temp", "institution": "Inst", "city": "Ankara"},
            headers=lab_tech_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/labs",
            json={"code": code, "name": "Temp", "institution": "Inst", "city": "Ankara"},
            headers=researcher_headers,
        ).status_code
        == 403
    )

    create_resp = client.post(
        "/api/labs",
        json={"code": code, "name": "Test Lab", "institution": "Test Uni", "city": "Bursa"},
        headers=admin_headers,
    )
    assert create_resp.status_code == 201
    lab_id = create_resp.json()["id"]

    # Duplicate lab code -> 409
    dup_resp = client.post(
        "/api/labs",
        json={"code": code, "name": "Dup", "institution": "Test Uni", "city": "Bursa"},
        headers=admin_headers,
    )
    assert dup_resp.status_code == 409
    assert dup_resp.json()["error"]["code"] == "CONFLICT"

    patch_resp = client.patch(
        f"/api/labs/{lab_id}",
        json={"city": "Eskisehir", "is_active": False},
        headers=admin_headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["city"] == "Eskisehir"
    assert patch_resp.json()["is_active"] is False


def test_donors_masking_and_rbac(
    client: TestClient,
    admin_headers: dict[str, str],
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    # Researcher ALWAYS gets vw_masked_donors, even when masked=false is explicitly requested
    res_list = client.get("/api/donors?masked=false", headers=researcher_headers)
    assert res_list.status_code == 200
    res_items = res_list.json()["data"]
    assert len(res_items) >= 4
    assert all(item["is_masked"] is True for item in res_items)
    names = {item["full_name"] for item in res_items}
    assert "A**** Y****" in names
    assert "Ç**** Ö****" in names
    assert "Ahmet Yilmaz" not in names

    first_id = res_items[0]["id"]
    res_one = client.get(f"/api/donors/{first_id}?masked=false", headers=researcher_headers)
    assert res_one.status_code == 200
    assert res_one.json()["is_masked"] is True

    # Admin / lab_tech get unmasked by default, and can opt into ?masked=true
    tech_list = client.get("/api/donors", headers=lab_tech_headers)
    assert tech_list.status_code == 200
    assert any(item["full_name"] == "Ahmet Yilmaz" for item in tech_list.json()["data"])
    assert all(item["is_masked"] is False for item in tech_list.json()["data"])

    admin_masked = client.get("/api/donors?masked=true", headers=admin_headers)
    assert admin_masked.status_code == 200
    assert all(item["is_masked"] is True for item in admin_masked.json()["data"])

    # Researcher write attempts -> 403
    ext_code = _uid("DNR-TST")
    assert (
        client.post(
            "/api/donors",
            json={"external_code": ext_code, "full_name": "Deneme Donör"},
            headers=researcher_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/donors/{first_id}",
            json={"consent_status": False},
            headers=researcher_headers,
        ).status_code
        == 403
    )
    assert client.delete(f"/api/donors/{first_id}", headers=researcher_headers).status_code == 403

    # Lab tech can create & update, cannot delete (403)
    created = client.post(
        "/api/donors",
        json={"external_code": ext_code, "full_name": "Deneme Donör", "email": "d@test.org"},
        headers=lab_tech_headers,
    )
    assert created.status_code == 201
    donor_id = created.json()["id"]

    updated = client.patch(
        f"/api/donors/{donor_id}",
        json={"birth_year": 1990},
        headers=lab_tech_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["birth_year"] == 1990

    assert client.delete(f"/api/donors/{donor_id}", headers=lab_tech_headers).status_code == 403

    # Admin deleting donor with existing samples -> 409; deleting unlinked donor -> 204
    assert client.delete(f"/api/donors/{first_id}", headers=admin_headers).status_code == 409
    assert client.delete(f"/api/donors/{donor_id}", headers=admin_headers).status_code == 204

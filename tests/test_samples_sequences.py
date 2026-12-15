"""Phase 2 tests for /api/samples and /api/sequences stored-procedure & motif flows."""

import uuid

from fastapi.testclient import TestClient


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def test_atomic_sample_registration_qc_and_error_cases(
    client: TestClient,
    admin_headers: dict[str, str],
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    lab_id = client.get("/api/labs", headers=lab_tech_headers).json()["data"][0]["id"]
    donor_id = client.get("/api/donors", headers=lab_tech_headers).json()["data"][0]["id"]
    accession = _uid("GT-API")

    # Researcher cannot register sample+sequence -> 403
    assert (
        client.post(
            "/api/samples/register-with-sequence",
            json={
                "accession_code": accession,
                "lab_id": lab_id,
                "donor_id": donor_id,
                "raw_sequence": "ATCG",
            },
            headers=researcher_headers,
        ).status_code
        == 403
    )

    # Invalid DNA -> 422 INVALID_DNA_SEQUENCE
    bad_dna = client.post(
        "/api/samples/register-with-sequence",
        json={
            "accession_code": accession,
            "lab_id": lab_id,
            "donor_id": donor_id,
            "raw_sequence": "ATGX123",
        },
        headers=lab_tech_headers,
    )
    assert bad_dna.status_code == 422
    assert bad_dna.json()["error"]["code"] == "INVALID_DNA_SEQUENCE"

    # Valid FASTA with header + lowercase + N -> 201 (GC = 50.0%)
    created = client.post(
        "/api/samples/register-with-sequence",
        json={
            "accession_code": accession,
            "lab_id": lab_id,
            "donor_id": donor_id,
            "raw_sequence": ">test_fasta\nggccaattNNNN",
            "sample_type": "DNA_EXTRACT",
            "notes": "Phase 2 API test",
        },
        headers=lab_tech_headers,
    )
    assert created.status_code == 201
    body = created.json()
    assert body["gc_content"] == 50.0
    assert body["qc_status"] == "PENDING"
    sample_id = body["sample_id"]
    sequence_id = body["sequence_id"]

    try:
        # Duplicate accession_code -> 409 CONFLICT
        dup = client.post(
            "/api/samples/register-with-sequence",
            json={
                "accession_code": accession,
                "lab_id": lab_id,
                "donor_id": donor_id,
                "raw_sequence": "ATCG",
            },
            headers=lab_tech_headers,
        )
        assert dup.status_code == 409
        assert dup.json()["error"]["code"] == "CONFLICT"

        # Summary list & detail endpoints
        summary = client.get(
            f"/api/samples?qc_status=PENDING&q={accession}",
            headers=researcher_headers,
        )
        assert summary.status_code == 200
        assert len(summary.json()["data"]) == 1
        assert summary.json()["data"][0]["masked_donor_name"].endswith("****")

        detail = client.get(f"/api/samples/{sample_id}", headers=researcher_headers)
        assert detail.status_code == 200
        assert len(detail.json()["sequences"]) == 1

        # Motif search on /api/sequences
        motif_ok = client.get("/api/sequences?motif=ggccaatt", headers=researcher_headers)
        assert motif_ok.status_code == 200
        assert any(s["id"] == sequence_id for s in motif_ok.json()["data"])

        motif_bad = client.get("/api/sequences?motif=XYZ", headers=researcher_headers)
        assert motif_bad.status_code == 422
        assert motif_bad.json()["error"]["code"] == "INVALID_DNA_SEQUENCE"

        # QC review: researcher -> 403, missing seq -> 404, lab_tech -> 200 closes job
        assert (
            client.patch(
                f"/api/sequences/{sequence_id}/qc",
                json={"qc_status": "PASSED"},
                headers=researcher_headers,
            ).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/sequences/999999999/qc",
                json={"qc_status": "FAILED"},
                headers=lab_tech_headers,
            ).status_code
            == 404
        )
        qc_done = client.patch(
            f"/api/sequences/{sequence_id}/qc",
            json={"qc_status": "PASSED", "qc_notes": "Approved in Phase 2 test"},
            headers=lab_tech_headers,
        )
        assert qc_done.status_code == 200
        assert qc_done.json()["qc_status"] == "PASSED"
        assert qc_done.json()["updated_jobs"] >= 1

        # Delete sample: lab_tech -> 403
        del_tech = client.delete(f"/api/samples/{sample_id}", headers=lab_tech_headers)
        assert del_tech.status_code == 403
    finally:
        del_resp = client.delete(f"/api/samples/{sample_id}", headers=admin_headers)
        assert del_resp.status_code == 204

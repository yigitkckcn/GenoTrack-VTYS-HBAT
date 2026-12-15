"""Phase 2 tests for /api/variants, /api/analysis-jobs, and /api/reports/*."""

import random

from fastapi.testclient import TestClient


def test_variants_search_crud_and_rbac(
    client: TestClient,
    admin_headers: dict[str, str],
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    # Indexed search on seeded BRCA1 variant
    search = client.get(
        "/api/variants?gene_symbol=BRCA1&chromosome=17&position_min=43000000&position_max=43100000",
        headers=researcher_headers,
    )
    assert search.status_code == 200
    items = search.json()["data"]
    assert len(items) >= 1
    assert items[0]["gene_symbol"] == "BRCA1"

    # Motif join search
    motif_search = client.get("/api/variants?motif=ATGCG", headers=researcher_headers)
    assert motif_search.status_code == 200
    assert len(motif_search.json()["data"]) >= 1

    seq_id = items[0]["sequence_id"]
    rand_pos = random.randint(50_000_000, 99_000_000)

    # Researcher cannot create variants -> 403
    assert (
        client.post(
            "/api/variants",
            json={
                "sequence_id": seq_id,
                "gene_symbol": "EGFR",
                "chromosome": "7",
                "position": rand_pos,
                "ref_allele": "A",
                "alt_allele": "T",
            },
            headers=researcher_headers,
        ).status_code
        == 403
    )

    # Validation errors -> 422 (position <= 0, identical alleles)
    assert (
        client.post(
            "/api/variants",
            json={
                "sequence_id": seq_id,
                "gene_symbol": "EGFR",
                "chromosome": "7",
                "position": 0,
                "ref_allele": "A",
                "alt_allele": "T",
            },
            headers=lab_tech_headers,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/variants",
            json={
                "sequence_id": seq_id,
                "gene_symbol": "EGFR",
                "chromosome": "7",
                "position": rand_pos,
                "ref_allele": "A",
                "alt_allele": "A",
            },
            headers=lab_tech_headers,
        ).status_code
        == 422
    )

    # Create, duplicate 409, PATCH, and admin-only DELETE
    created = client.post(
        "/api/variants",
        json={
            "sequence_id": seq_id,
            "gene_symbol": "egfr",
            "chromosome": "7",
            "position": rand_pos,
            "ref_allele": "a",
            "alt_allele": "t",
            "clinical_significance": "LIKELY_PATHOGENIC",
            "risk_score": 78.5,
        },
        headers=lab_tech_headers,
    )
    assert created.status_code == 201
    variant_id = created.json()["id"]
    assert created.json()["gene_symbol"] == "EGFR"

    try:
        dup = client.post(
            "/api/variants",
            json={
                "sequence_id": seq_id,
                "gene_symbol": "EGFR",
                "chromosome": "7",
                "position": rand_pos,
                "ref_allele": "A",
                "alt_allele": "T",
            },
            headers=lab_tech_headers,
        )
        assert dup.status_code == 409

        patched = client.patch(
            f"/api/variants/{variant_id}",
            json={"risk_score": 88.0},
            headers=lab_tech_headers,
        )
        assert patched.status_code == 200
        assert patched.json()["risk_score"] == 88.0

        assert (
            client.delete(f"/api/variants/{variant_id}", headers=lab_tech_headers).status_code
            == 403
        )
    finally:
        del_resp = client.delete(f"/api/variants/{variant_id}", headers=admin_headers)
        assert del_resp.status_code == 204


def test_analysis_jobs_and_view_reports(
    client: TestClient,
    lab_tech_headers: dict[str, str],
    researcher_headers: dict[str, str],
) -> None:
    seqs = client.get("/api/sequences", headers=researcher_headers).json()["data"]
    assert len(seqs) >= 1
    seq_id = seqs[0]["id"]

    # Researcher cannot create analysis jobs -> 403
    assert (
        client.post(
            "/api/analysis-jobs",
            json={"sequence_id": seq_id, "job_type": "QC_AND_GC"},
            headers=researcher_headers,
        ).status_code
        == 403
    )

    # Lab tech runs MOTIF_SCAN & QC_AND_GC jobs
    motif_job = client.post(
        "/api/analysis-jobs",
        json={"sequence_id": seq_id, "job_type": "MOTIF_SCAN", "motif": "ATCG"},
        headers=lab_tech_headers,
    )
    assert motif_job.status_code == 201
    assert motif_job.json()["status"] == "COMPLETED"
    assert "Motif ATCG matched" in motif_job.json()["result_summary"]

    jobs_list = client.get(
        f"/api/analysis-jobs?sequence_id={seq_id}&job_type=MOTIF_SCAN",
        headers=researcher_headers,
    )
    assert jobs_list.status_code == 200
    assert len(jobs_list.json()["data"]) >= 1

    # All 3 report view endpoints work for researcher
    lab_act = client.get("/api/reports/lab-activity", headers=researcher_headers)
    assert lab_act.status_code == 200
    assert len(lab_act.json()) >= 3

    var_risk = client.get("/api/reports/variant-risk", headers=researcher_headers)
    assert var_risk.status_code == 200
    assert any(r["gene_symbol"] == "BRCA1" for r in var_risk.json())

    failed_qc = client.get("/api/reports/failed-qc", headers=researcher_headers)
    assert failed_qc.status_code == 200
    assert any(r["accession_code"] == "GT-2026-002" for r in failed_qc.json())

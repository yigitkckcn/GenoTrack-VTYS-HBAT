"""Phase 1 tests for PostgreSQL schema objects, UDFs, SPs, views, and RBAC roles."""

from decimal import Decimal

import psycopg
import pytest
from src.backend.db import apply_sql_files


def test_sql_scripts_are_idempotent(db_conn: psycopg.Connection) -> None:
    applied = apply_sql_files(db_conn)
    assert len(applied) == 7
    assert applied[0] == "01_schema.sql"
    assert applied[-1] == "07_seed.sql"


def test_core_db_objects_exist(db_conn: psycopg.Connection) -> None:
    tables = {
        row["table_name"]
        for row in db_conn.execute(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            """
        ).fetchall()
    }
    assert {
        "labs",
        "users",
        "donors",
        "samples",
        "sequences",
        "variants",
        "analysis_jobs",
    }.issubset(tables)

    views = {
        row["table_name"]
        for row in db_conn.execute(
            """
            SELECT table_name
            FROM information_schema.views
            WHERE table_schema = 'public'
            """
        ).fetchall()
    }
    assert {
        "vw_masked_donors",
        "vw_sample_sequence_summary",
        "vw_variant_risk_report",
        "vw_lab_activity_dashboard",
        "vw_failed_qc_samples",
    }.issubset(views)

    routines = {
        (row["routine_name"], row["routine_type"])
        for row in db_conn.execute(
            """
            SELECT routine_name, routine_type
            FROM information_schema.routines
            WHERE routine_schema = 'public'
            """
        ).fetchall()
    }
    assert ("fn_is_valid_dna", "FUNCTION") in routines
    assert ("fn_calculate_gc_content", "FUNCTION") in routines
    assert ("fn_mask_sensitive_text", "FUNCTION") in routines
    assert ("sp_register_sample_with_sequence", "PROCEDURE") in routines
    assert ("sp_finalize_qc_review", "PROCEDURE") in routines

    roles = {
        row["rolname"]
        for row in db_conn.execute(
            "SELECT rolname FROM pg_roles WHERE rolname LIKE 'genotrack_%'"
        ).fetchall()
    }
    assert {"genotrack_admin", "genotrack_lab_tech", "genotrack_researcher"}.issubset(roles)


def test_udf_dna_validation_and_gc_content(db_conn: psycopg.Connection) -> None:
    assert db_conn.execute("SELECT fn_is_valid_dna('atcgN') AS ok").fetchone()["ok"] is True
    assert db_conn.execute("SELECT fn_is_valid_dna('>hdr\nAT CG\n') AS ok").fetchone()["ok"] is True
    assert db_conn.execute("SELECT fn_is_valid_dna('ATGX') AS ok").fetchone()["ok"] is False
    assert db_conn.execute("SELECT fn_is_valid_dna('') AS ok").fetchone()["ok"] is False
    assert db_conn.execute("SELECT fn_is_valid_dna(NULL) AS ok").fetchone()["ok"] is False

    # N bases are excluded from denominator: 2 GC / 4 ACGT = 50.00%
    gc_with_n = db_conn.execute("SELECT fn_calculate_gc_content('GCATNNNN') AS gc").fetchone()["gc"]
    assert gc_with_n == Decimal("50.00")

    gc_all_n = db_conn.execute("SELECT fn_calculate_gc_content('NNNN') AS gc").fetchone()["gc"]
    assert gc_all_n == Decimal("0.00")

    assert db_conn.execute("SELECT fn_calculate_gc_content(NULL) AS gc").fetchone()["gc"] is None

    with pytest.raises(psycopg.Error) as exc_info:
        with db_conn.transaction():
            db_conn.execute("SELECT fn_calculate_gc_content('ATGCZ')")
    assert exc_info.value.sqlstate == "22023"


def test_udf_mask_sensitive_text(db_conn: psycopg.Connection) -> None:
    row = db_conn.execute(
        """
        SELECT
            fn_mask_sensitive_text('Çağrı Öztürk') AS turk_name,
            fn_mask_sensitive_text('A') AS single_char,
            fn_mask_sensitive_text('ali@lab.edu.tr') AS email_mask,
            fn_mask_sensitive_text('') AS empty_val,
            fn_mask_sensitive_text(NULL) AS null_val
        """
    ).fetchone()
    assert row["turk_name"] == "Ç**** Ö****"
    assert row["single_char"] == "*"
    assert row["email_mask"] == "a****@l****.edu.tr"
    assert row["empty_val"] == ""
    assert row["null_val"] is None


def test_stored_procedures_atomic_and_error_paths(db_conn: psycopg.Connection) -> None:
    lab_id = db_conn.execute("SELECT id FROM labs WHERE code = 'LAB-ANK-01'").fetchone()["id"]
    donor_id = db_conn.execute(
        "SELECT id FROM donors WHERE external_code = 'DNR-1001'"
    ).fetchone()["id"]
    tech_id = db_conn.execute(
        "SELECT id FROM users WHERE email = 'tech@genotrack.local'"
    ).fetchone()["id"]
    admin_id = db_conn.execute(
        "SELECT id FROM users WHERE email = 'admin@genotrack.local'"
    ).fetchone()["id"]

    with db_conn.transaction():
        reg = db_conn.execute(
            """
            CALL sp_register_sample_with_sequence(
                %s, %s, %s, %s, %s, %s, %s, %s,
                NULL, NULL, NULL, NULL
            )
            """,
            ("GT-TEST-SP-001", lab_id, donor_id, tech_id, ">hdr\nGGCCAAtt", "BLOOD", None, "test"),
        ).fetchone()
        assert reg["out_sample_id"] > 0
        assert reg["out_sequence_id"] > 0
        assert reg["out_job_id"] > 0
        assert reg["out_gc_content"] == Decimal("50.00")

        # Duplicate accession_code -> 23505
        with pytest.raises(psycopg.Error) as dup_exc:
            with db_conn.transaction():
                db_conn.execute(
                    """
                    CALL sp_register_sample_with_sequence(
                        %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL, NULL
                    )
                    """,
                    ("GT-TEST-SP-001", lab_id, donor_id, tech_id, "ATCG", "BLOOD", None, None),
                )
        assert dup_exc.value.sqlstate == "23505"

        # Invalid DNA -> 22023
        with pytest.raises(psycopg.Error) as bad_dna_exc:
            with db_conn.transaction():
                db_conn.execute(
                    """
                    CALL sp_register_sample_with_sequence(
                        %s, %s, %s, %s, %s, %s, %s, %s,
                        NULL, NULL, NULL, NULL
                    )
                    """,
                    ("GT-TEST-SP-BAD", lab_id, donor_id, tech_id, "ATGX", "BLOOD", None, None),
                )
        assert bad_dna_exc.value.sqlstate == "22023"

        # Finalize QC review closes open analysis_job
        fin = db_conn.execute(
            "CALL sp_finalize_qc_review(%s, %s, %s, %s, NULL)",
            (reg["out_sequence_id"], admin_id, "PASSED", "Verified in test"),
        ).fetchone()
        assert fin["out_updated_jobs"] == 1

        job = db_conn.execute(
            "SELECT status, reviewed_by_user_id FROM analysis_jobs WHERE id = %s",
            (reg["out_job_id"],),
        ).fetchone()
        assert job["status"] == "COMPLETED"
        assert job["reviewed_by_user_id"] == admin_id

        # Missing sequence -> P0002
        with pytest.raises(psycopg.Error) as missing_exc:
            with db_conn.transaction():
                db_conn.execute(
                    "CALL sp_finalize_qc_review(%s, %s, %s, %s, NULL)",
                    (999999999, admin_id, "FAILED", "Missing"),
                )
        assert missing_exc.value.sqlstate == "P0002"

        # Invalid QC status -> 22023
        with pytest.raises(psycopg.Error) as bad_status_exc:
            with db_conn.transaction():
                db_conn.execute(
                    "CALL sp_finalize_qc_review(%s, %s, %s, %s, NULL)",
                    (reg["out_sequence_id"], admin_id, "PENDING", "Invalid final"),
                )
        assert bad_status_exc.value.sqlstate == "22023"


def test_db_level_rbac_researcher_and_lab_tech(db_conn: psycopg.Connection) -> None:
    # Researcher can read vw_masked_donors (masked) but is blocked from raw donors & users
    with db_conn.transaction():
        db_conn.execute("SET LOCAL ROLE genotrack_researcher")
        masked_rows = db_conn.execute(
            "SELECT masked_full_name, masked_email FROM vw_masked_donors ORDER BY id"
        ).fetchall()
        assert len(masked_rows) >= 4
        assert masked_rows[0]["masked_full_name"] == "A**** Y****"

        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with db_conn.transaction():
                db_conn.execute("SELECT * FROM donors")

        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with db_conn.transaction():
                db_conn.execute("SELECT * FROM users")

    # Lab tech can read non-sensitive user columns, blocked from password_hash
    with db_conn.transaction():
        db_conn.execute("SET LOCAL ROLE genotrack_lab_tech")
        users = db_conn.execute("SELECT id, email, role FROM users").fetchall()
        assert len(users) >= 3

        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with db_conn.transaction():
                db_conn.execute("SELECT password_hash FROM users")

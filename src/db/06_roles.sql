-- GenoTrack PostgreSQL Roles & Grants (Neon-compatible, zero SUPERUSER)

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genotrack_admin') THEN
        CREATE ROLE genotrack_admin NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genotrack_lab_tech') THEN
        CREATE ROLE genotrack_lab_tech NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genotrack_researcher') THEN
        CREATE ROLE genotrack_researcher NOLOGIN;
    END IF;

    -- Allow the current application connection role to execute SET LOCAL ROLE
    IF current_user NOT IN ('genotrack_admin', 'genotrack_lab_tech', 'genotrack_researcher') THEN
        EXECUTE format(
            'GRANT genotrack_admin, genotrack_lab_tech, genotrack_researcher TO %I',
            current_user
        );
    END IF;
END;
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL PROCEDURES IN SCHEMA public FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO genotrack_admin, genotrack_lab_tech, genotrack_researcher;

-- genotrack_admin: full CRUD & execution
GRANT SELECT, INSERT, UPDATE, DELETE ON
    labs, users, donors, samples, sequences, variants, analysis_jobs
    TO genotrack_admin;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO genotrack_admin;
GRANT SELECT ON
    vw_masked_donors,
    vw_sample_sequence_summary,
    vw_variant_risk_report,
    vw_lab_activity_dashboard,
    vw_failed_qc_samples
    TO genotrack_admin;
GRANT EXECUTE ON FUNCTION
    fn_is_valid_dna(TEXT),
    fn_calculate_gc_content(TEXT),
    fn_mask_sensitive_text(TEXT)
    TO genotrack_admin;
GRANT EXECUTE ON PROCEDURE
    sp_register_sample_with_sequence(TEXT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, TEXT, TEXT),
    sp_finalize_qc_review(BIGINT, BIGINT, TEXT, TEXT)
    TO genotrack_admin;

-- genotrack_lab_tech: operational CRUD (excluding password_hash and admin-only deletes)
REVOKE ALL ON labs, users, donors, samples, sequences, variants, analysis_jobs
    FROM genotrack_lab_tech;
GRANT SELECT ON labs TO genotrack_lab_tech;
GRANT SELECT (id, lab_id, email, full_name, role, is_active, created_at)
    ON users TO genotrack_lab_tech;
GRANT SELECT, INSERT, UPDATE ON
    donors, samples, sequences, variants, analysis_jobs
    TO genotrack_lab_tech;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO genotrack_lab_tech;
GRANT SELECT ON
    vw_masked_donors,
    vw_sample_sequence_summary,
    vw_variant_risk_report,
    vw_lab_activity_dashboard,
    vw_failed_qc_samples
    TO genotrack_lab_tech;
GRANT EXECUTE ON FUNCTION
    fn_is_valid_dna(TEXT),
    fn_calculate_gc_content(TEXT),
    fn_mask_sensitive_text(TEXT)
    TO genotrack_lab_tech;
GRANT EXECUTE ON PROCEDURE
    sp_register_sample_with_sequence(TEXT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, TEXT, TEXT),
    sp_finalize_qc_review(BIGINT, BIGINT, TEXT, TEXT)
    TO genotrack_lab_tech;

-- genotrack_researcher: read-only, strictly blocked from raw donors & users tables
REVOKE ALL ON donors, users FROM genotrack_researcher;
GRANT SELECT ON labs, samples, sequences, variants, analysis_jobs TO genotrack_researcher;
GRANT SELECT ON
    vw_masked_donors,
    vw_sample_sequence_summary,
    vw_variant_risk_report,
    vw_lab_activity_dashboard,
    vw_failed_qc_samples
    TO genotrack_researcher;
GRANT EXECUTE ON FUNCTION
    fn_is_valid_dna(TEXT),
    fn_calculate_gc_content(TEXT),
    fn_mask_sensitive_text(TEXT)
    TO genotrack_researcher;
REVOKE EXECUTE ON PROCEDURE
    sp_register_sample_with_sequence(TEXT, BIGINT, BIGINT, BIGINT, TEXT, TEXT, TEXT, TEXT),
    sp_finalize_qc_review(BIGINT, BIGINT, TEXT, TEXT)
    FROM genotrack_researcher;

-- GenoTrack Reporting & Masking Views (5 mandatory views)
-- Views keep default PostgreSQL security_invoker = false so restricted roles
-- can query vw_masked_donors without direct SELECT permission on donors.

CREATE OR REPLACE VIEW vw_masked_donors AS
SELECT
    d.id,
    fn_mask_sensitive_text(d.external_code) AS masked_external_code,
    fn_mask_sensitive_text(d.full_name)     AS masked_full_name,
    fn_mask_sensitive_text(d.email)         AS masked_email,
    d.birth_year,
    d.biological_sex,
    d.consent_status,
    d.created_at
FROM donors AS d;

CREATE OR REPLACE VIEW vw_sample_sequence_summary AS
WITH variant_counts AS (
    SELECT
        v.sequence_id,
        COUNT(*)::INTEGER AS variant_count
    FROM variants AS v
    GROUP BY v.sequence_id
)
SELECT
    s.id                                AS sample_id,
    s.accession_code,
    s.sample_type,
    s.collected_at,
    l.id                                AS lab_id,
    l.code                              AS lab_code,
    l.name                              AS lab_name,
    d.id                                AS donor_id,
    fn_mask_sensitive_text(d.full_name) AS masked_donor_name,
    seq.id                              AS sequence_id,
    seq.fasta_header,
    seq.sequence_length,
    seq.gc_content,
    seq.qc_status,
    seq.reviewed_at,
    COALESCE(vc.variant_count, 0)       AS variant_count
FROM samples AS s
JOIN labs AS l ON l.id = s.lab_id
JOIN donors AS d ON d.id = s.donor_id
LEFT JOIN sequences AS seq ON seq.sample_id = s.id
LEFT JOIN variant_counts AS vc ON vc.sequence_id = seq.id;

CREATE OR REPLACE VIEW vw_variant_risk_report AS
SELECT
    v.gene_symbol,
    v.chromosome,
    COUNT(*)::INTEGER                                                           AS total_variants,
    COUNT(*) FILTER (WHERE v.clinical_significance = 'PATHOGENIC')::INTEGER     AS pathogenic_count,
    COUNT(*) FILTER (WHERE v.clinical_significance = 'LIKELY_PATHOGENIC')::INTEGER
                                                                                AS likely_pathogenic_count,
    ROUND(AVG(v.risk_score), 2)                                                 AS avg_risk_score,
    MAX(v.risk_score)                                                           AS max_risk_score,
    COUNT(DISTINCT seq.sample_id)::INTEGER                                      AS affected_sample_count,
    MAX(v.detected_at)                                                          AS latest_detected_at
FROM variants AS v
JOIN sequences AS seq ON seq.id = v.sequence_id
WHERE v.clinical_significance IN ('PATHOGENIC', 'LIKELY_PATHOGENIC')
GROUP BY v.gene_symbol, v.chromosome;

CREATE OR REPLACE VIEW vw_lab_activity_dashboard AS
WITH lab_samples AS (
    SELECT
        s.lab_id,
        COUNT(*)::INTEGER AS total_samples,
        MAX(s.collected_at) AS latest_sample_at
    FROM samples AS s
    GROUP BY s.lab_id
),
lab_sequences AS (
    SELECT
        s.lab_id,
        COUNT(seq.id)::INTEGER                                             AS total_sequences,
        COUNT(seq.id) FILTER (WHERE seq.qc_status = 'PASSED')::INTEGER     AS passed_qc_count,
        COUNT(seq.id) FILTER (WHERE seq.qc_status = 'FAILED')::INTEGER     AS failed_qc_count,
        COUNT(seq.id) FILTER (WHERE seq.qc_status = 'PENDING')::INTEGER    AS pending_qc_count,
        ROUND(AVG(seq.gc_content), 2)                                      AS avg_gc_content
    FROM samples AS s
    JOIN sequences AS seq ON seq.sample_id = s.id
    GROUP BY s.lab_id
),
lab_jobs AS (
    SELECT
        s.lab_id,
        COUNT(aj.id) FILTER (WHERE aj.status IN ('PENDING', 'RUNNING'))::INTEGER
            AS open_analysis_jobs
    FROM samples AS s
    JOIN sequences AS seq ON seq.sample_id = s.id
    JOIN analysis_jobs AS aj ON aj.sequence_id = seq.id
    GROUP BY s.lab_id
)
SELECT
    l.id                                  AS lab_id,
    l.code                                AS lab_code,
    l.name                                AS lab_name,
    l.city,
    COALESCE(ls.total_samples, 0)         AS total_samples,
    COALESCE(lq.total_sequences, 0)       AS total_sequences,
    COALESCE(lq.passed_qc_count, 0)       AS passed_qc_count,
    COALESCE(lq.failed_qc_count, 0)       AS failed_qc_count,
    COALESCE(lq.pending_qc_count, 0)      AS pending_qc_count,
    lq.avg_gc_content,
    COALESCE(lj.open_analysis_jobs, 0)    AS open_analysis_jobs,
    ls.latest_sample_at
FROM labs AS l
LEFT JOIN lab_samples AS ls ON ls.lab_id = l.id
LEFT JOIN lab_sequences AS lq ON lq.lab_id = l.id
LEFT JOIN lab_jobs AS lj ON lj.lab_id = l.id;

CREATE OR REPLACE VIEW vw_failed_qc_samples AS
SELECT
    seq.id                              AS sequence_id,
    s.id                                AS sample_id,
    s.accession_code,
    l.code                              AS lab_code,
    l.name                              AS lab_name,
    fn_mask_sensitive_text(d.full_name) AS masked_donor_name,
    seq.sequence_length,
    seq.gc_content,
    seq.qc_status,
    seq.qc_notes,
    seq.reviewed_at,
    s.collected_at
FROM sequences AS seq
JOIN samples AS s ON s.id = seq.sample_id
JOIN labs AS l ON l.id = s.lab_id
JOIN donors AS d ON d.id = s.donor_id
WHERE seq.qc_status = 'FAILED';

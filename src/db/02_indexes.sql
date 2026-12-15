-- GenoTrack Indexes (PostgreSQL 15+)
-- B-Tree, Composite, Partial, and optional pg_trgm GIN motif indexes.

CREATE INDEX IF NOT EXISTS idx_users_lab_id          ON users (lab_id);
CREATE INDEX IF NOT EXISTS idx_samples_lab_collected ON samples (lab_id, collected_at DESC);
CREATE INDEX IF NOT EXISTS idx_samples_donor_id      ON samples (donor_id);
CREATE INDEX IF NOT EXISTS idx_samples_collected_by  ON samples (collected_by_user_id);
CREATE INDEX IF NOT EXISTS idx_sequences_sample_id   ON sequences (sample_id);
CREATE INDEX IF NOT EXISTS idx_sequences_qc_status   ON sequences (qc_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_variants_gene_chr_pos ON variants (gene_symbol, chromosome, position);
CREATE INDEX IF NOT EXISTS idx_variants_high_risk    ON variants (clinical_significance, risk_score DESC)
    INCLUDE (sequence_id, gene_symbol)
    WHERE clinical_significance IN ('PATHOGENIC', 'LIKELY_PATHOGENIC');

CREATE INDEX IF NOT EXISTS idx_jobs_sequence_status  ON analysis_jobs (sequence_id, status);
CREATE INDEX IF NOT EXISTS idx_jobs_open_status      ON analysis_jobs (status, created_at)
    WHERE status IN ('PENDING', 'RUNNING');
CREATE INDEX IF NOT EXISTS idx_jobs_requested_by     ON analysis_jobs (requested_by_user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_reviewed_by      ON analysis_jobs (reviewed_by_user_id)
    WHERE reviewed_by_user_id IS NOT NULL;

DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE INDEX IF NOT EXISTS idx_sequences_raw_trgm
        ON sequences USING GIN (raw_sequence gin_trgm_ops);
EXCEPTION
    WHEN insufficient_privilege THEN
        RAISE NOTICE 'Skipping pg_trgm extension/index due to insufficient privilege';
END;
$$;

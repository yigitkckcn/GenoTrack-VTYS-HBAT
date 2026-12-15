-- GenoTrack Core 3NF Schema (PostgreSQL 15+)
-- Idempotent DDL for the 7 core entities:
-- labs, users, donors, samples, sequences, variants, analysis_jobs.

CREATE TABLE IF NOT EXISTS labs (
    id          BIGINT GENERATED ALWAYS AS IDENTITY,
    code        TEXT        NOT NULL,
    name        TEXT        NOT NULL,
    institution TEXT        NOT NULL,
    city        TEXT        NOT NULL,
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_labs PRIMARY KEY (id),
    CONSTRAINT uq_labs_code UNIQUE (code),
    CONSTRAINT chk_labs_code_not_blank CHECK (btrim(code) <> '')
);

CREATE TABLE IF NOT EXISTS users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY,
    lab_id        BIGINT      NOT NULL,
    email         TEXT        NOT NULL,
    full_name     TEXT        NOT NULL,
    password_hash TEXT        NOT NULL,
    role          TEXT        NOT NULL DEFAULT 'researcher',
    is_active     BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_users PRIMARY KEY (id),
    CONSTRAINT fk_users_lab FOREIGN KEY (lab_id) REFERENCES labs(id) ON DELETE RESTRICT,
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT chk_users_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT chk_users_role CHECK (role IN ('admin', 'lab_tech', 'researcher'))
);

CREATE TABLE IF NOT EXISTS donors (
    id             BIGINT GENERATED ALWAYS AS IDENTITY,
    external_code  TEXT        NOT NULL,
    full_name      TEXT        NOT NULL,
    email          TEXT,
    birth_year     SMALLINT,
    biological_sex TEXT        NOT NULL DEFAULT 'UNKNOWN',
    consent_status BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_donors PRIMARY KEY (id),
    CONSTRAINT uq_donors_external_code UNIQUE (external_code),
    CONSTRAINT chk_donors_email CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT chk_donors_birth_year CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2100),
    CONSTRAINT chk_donors_sex CHECK (biological_sex IN ('FEMALE', 'MALE', 'OTHER', 'UNKNOWN'))
);

CREATE TABLE IF NOT EXISTS samples (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY,
    accession_code       TEXT        NOT NULL,
    lab_id               BIGINT      NOT NULL,
    donor_id             BIGINT      NOT NULL,
    collected_by_user_id BIGINT      NOT NULL,
    sample_type          TEXT        NOT NULL DEFAULT 'BLOOD',
    collected_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    notes                TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_samples PRIMARY KEY (id),
    CONSTRAINT uq_samples_accession_code UNIQUE (accession_code),
    CONSTRAINT chk_samples_accession_not_blank CHECK (btrim(accession_code) <> ''),
    CONSTRAINT fk_samples_lab FOREIGN KEY (lab_id) REFERENCES labs(id) ON DELETE RESTRICT,
    CONSTRAINT fk_samples_donor FOREIGN KEY (donor_id) REFERENCES donors(id) ON DELETE RESTRICT,
    CONSTRAINT fk_samples_collector FOREIGN KEY (collected_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_samples_type CHECK (sample_type IN ('BLOOD', 'SALIVA', 'TISSUE', 'SWAB', 'DNA_EXTRACT'))
);

CREATE TABLE IF NOT EXISTS sequences (
    id              BIGINT GENERATED ALWAYS AS IDENTITY,
    sample_id       BIGINT       NOT NULL,
    fasta_header    TEXT,
    raw_sequence    TEXT         NOT NULL,
    sequence_length INTEGER      GENERATED ALWAYS AS (char_length(raw_sequence)) STORED,
    gc_content      NUMERIC(5,2) NOT NULL,
    qc_status       TEXT         NOT NULL DEFAULT 'PENDING',
    qc_notes        TEXT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    reviewed_at     TIMESTAMPTZ,
    CONSTRAINT pk_sequences PRIMARY KEY (id),
    CONSTRAINT fk_sequences_sample FOREIGN KEY (sample_id) REFERENCES samples(id) ON DELETE CASCADE,
    CONSTRAINT chk_sequences_valid_dna CHECK (
        char_length(raw_sequence) > 0 AND raw_sequence ~ '^[ATCGNatcgn]+$'
    ),
    CONSTRAINT chk_sequences_gc_range CHECK (gc_content BETWEEN 0 AND 100),
    CONSTRAINT chk_sequences_qc_status CHECK (qc_status IN ('PENDING', 'PASSED', 'FAILED'))
);

CREATE TABLE IF NOT EXISTS variants (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY,
    sequence_id           BIGINT       NOT NULL,
    gene_symbol           TEXT         NOT NULL,
    chromosome            TEXT         NOT NULL,
    position              BIGINT       NOT NULL,
    ref_allele            TEXT         NOT NULL,
    alt_allele            TEXT         NOT NULL,
    clinical_significance TEXT         NOT NULL DEFAULT 'UNCERTAIN',
    risk_score            NUMERIC(5,2) NOT NULL DEFAULT 0.00,
    detected_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT pk_variants PRIMARY KEY (id),
    CONSTRAINT fk_variants_sequence FOREIGN KEY (sequence_id) REFERENCES sequences(id) ON DELETE CASCADE,
    CONSTRAINT chk_variants_chromosome CHECK (
        chromosome ~ '^(?:chr)?(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT)$'
    ),
    CONSTRAINT chk_variants_position_positive CHECK (position > 0),
    CONSTRAINT chk_variants_alleles_valid CHECK (
        ref_allele ~ '^[ATCGNatcgn]+$'
        AND alt_allele ~ '^[ATCGNatcgn]+$'
        AND upper(ref_allele) <> upper(alt_allele)
    ),
    CONSTRAINT chk_variants_clinical_sig CHECK (
        clinical_significance IN (
            'BENIGN',
            'LIKELY_BENIGN',
            'UNCERTAIN',
            'LIKELY_PATHOGENIC',
            'PATHOGENIC'
        )
    ),
    CONSTRAINT chk_variants_risk_score CHECK (risk_score BETWEEN 0 AND 100),
    CONSTRAINT uq_variants_seq_locus UNIQUE (
        sequence_id, chromosome, position, ref_allele, alt_allele
    )
);

CREATE TABLE IF NOT EXISTS analysis_jobs (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY,
    sequence_id          BIGINT      NOT NULL,
    requested_by_user_id BIGINT      NOT NULL,
    reviewed_by_user_id  BIGINT,
    job_type             TEXT        NOT NULL DEFAULT 'QC_AND_GC',
    status               TEXT        NOT NULL DEFAULT 'PENDING',
    result_summary       TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at         TIMESTAMPTZ,
    CONSTRAINT pk_analysis_jobs PRIMARY KEY (id),
    CONSTRAINT fk_jobs_sequence FOREIGN KEY (sequence_id) REFERENCES sequences(id) ON DELETE CASCADE,
    CONSTRAINT fk_jobs_requested_by FOREIGN KEY (requested_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT fk_jobs_reviewed_by FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT chk_jobs_type CHECK (job_type IN ('QC_AND_GC', 'VARIANT_CALL', 'MOTIF_SCAN')),
    CONSTRAINT chk_jobs_status CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
    CONSTRAINT chk_jobs_completed_ts CHECK (completed_at IS NULL OR completed_at >= created_at)
);

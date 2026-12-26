-- GenoTrack Idempotent Seed Dataset
-- Inert '!LOCKED!' password_hash avoids hardcoded credentials in SQL;
-- test fixtures and optional SEED_DEMO_PASSWORD populate bcrypt hashes at runtime.

INSERT INTO labs (code, name, institution, city)
VALUES
    ('LAB-ANK-01', 'Hacettepe Genomik Laboratuvari', 'Hacettepe Universitesi', 'Ankara'),
    ('LAB-IST-01', 'Istanbul Klinik Molekuler Tanı', 'Istanbul Tip Fakultesi', 'Istanbul'),
    ('LAB-IZM-01', 'Ege Biyoinformatik Merkezi', 'Ege Universitesi', 'Izmir')
ON CONFLICT (code) DO NOTHING;

INSERT INTO users (lab_id, email, full_name, password_hash, role)
SELECT l.id, v.email, v.full_name, '!LOCKED!', v.role
FROM (
    VALUES
        ('LAB-ANK-01', 'admin@genotrack.local',      'Dr. Selin Demir',   'admin'),
        ('LAB-ANK-01', 'tech@genotrack.local',       'Kerem Kaya',        'lab_tech'),
        ('LAB-IST-01', 'researcher@genotrack.local', 'Dr. Elif Yilmaz',   'researcher')
) AS v(lab_code, email, full_name, role)
JOIN labs AS l ON l.code = v.lab_code
ON CONFLICT (email) DO NOTHING;

INSERT INTO donors (external_code, full_name, email, birth_year, biological_sex, consent_status)
VALUES
    ('DNR-1001', 'Ahmet Yilmaz',  'ahmet.yilmaz@example.org',  1985, 'MALE',    TRUE),
    ('DNR-1002', 'Çağrı Öztürk',  'cagri.ozturk@example.org',  1992, 'MALE',    TRUE),
    ('DNR-1003', 'Zeynep Arslan', 'zeynep.arslan@lab.edu.tr',  1979, 'FEMALE',  TRUE),
    ('DNR-1004', 'Mert Şahin',    NULL,                        2001, 'UNKNOWN', TRUE)
ON CONFLICT (external_code) DO NOTHING;

DO $$
DECLARE
    v_lab_ank   BIGINT;
    v_lab_ist   BIGINT;
    v_donor_1   BIGINT;
    v_donor_2   BIGINT;
    v_donor_3   BIGINT;
    v_tech_id   BIGINT;
    v_admin_id  BIGINT;
    v_s1        BIGINT;
    v_seq1      BIGINT;
    v_j1        BIGINT;
    v_gc1       NUMERIC;
    v_s2        BIGINT;
    v_seq2      BIGINT;
    v_j2        BIGINT;
    v_gc2       NUMERIC;
    v_s3        BIGINT;
    v_seq3      BIGINT;
    v_j3        BIGINT;
    v_gc3       NUMERIC;
    v_upd_jobs  INTEGER;
BEGIN
    SELECT id INTO v_lab_ank  FROM labs   WHERE code = 'LAB-ANK-01';
    SELECT id INTO v_lab_ist  FROM labs   WHERE code = 'LAB-IST-01';
    SELECT id INTO v_donor_1  FROM donors WHERE external_code = 'DNR-1001';
    SELECT id INTO v_donor_2  FROM donors WHERE external_code = 'DNR-1002';
    SELECT id INTO v_donor_3  FROM donors WHERE external_code = 'DNR-1003';
    SELECT id INTO v_tech_id  FROM users  WHERE email = 'tech@genotrack.local';
    SELECT id INTO v_admin_id FROM users  WHERE email = 'admin@genotrack.local';

    IF NOT EXISTS (SELECT 1 FROM samples WHERE accession_code = 'GT-2026-001') THEN
        CALL sp_register_sample_with_sequence(
            'GT-2026-001',
            v_lab_ank,
            v_donor_1,
            v_tech_id,
            '>GT-2026-001 BRCA1 exon11' || E'\n' || 'ATGCGATGCGATGCGCTAGCGATCGATCGATGCGCTAGCGATCGATCGAT',
            'BLOOD',
            NULL,
            'High-depth targeted amplicon',
            v_s1, v_seq1, v_j1, v_gc1
        );
        CALL sp_finalize_qc_review(v_seq1, v_admin_id, 'PASSED', 'Clean Phred Q30+ baseline', v_upd_jobs);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM samples WHERE accession_code = 'GT-2026-002') THEN
        CALL sp_register_sample_with_sequence(
            'GT-2026-002',
            v_lab_ist,
            v_donor_2,
            v_tech_id,
            'NNNNNNNNNNATATATATATATATATATNNNNNNNNNN',
            'SALIVA',
            'GT-2026-002 low-complexity read',
            'Low yield extraction',
            v_s2, v_seq2, v_j2, v_gc2
        );
        CALL sp_finalize_qc_review(v_seq2, v_admin_id, 'FAILED', 'Excessive N bases and low GC%', v_upd_jobs);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM samples WHERE accession_code = 'GT-2026-003') THEN
        CALL sp_register_sample_with_sequence(
            'GT-2026-003',
            v_lab_ank,
            v_donor_3,
            v_tech_id,
            'GCGCGCATCGATGCGCTAGCTAGCGATCGATCGTAGCGATCGATCGATCG',
            'DNA_EXTRACT',
            'GT-2026-003 TP53 panel',
            'Awaiting secondary review',
            v_s3, v_seq3, v_j3, v_gc3
        );
    END IF;
END;
$$;

INSERT INTO variants (
    sequence_id, gene_symbol, chromosome, position,
    ref_allele, alt_allele, clinical_significance, risk_score
)
SELECT seq.id, v.gene_symbol, v.chromosome, v.position,
       v.ref_allele, v.alt_allele, v.clinical_significance, v.risk_score
FROM (
    VALUES
        ('GT-2026-001', 'BRCA1', '17', 43071077::BIGINT, 'C', 'T', 'PATHOGENIC',        92.50::NUMERIC(5,2)),
        ('GT-2026-001', 'CFTR',  '7',  117559590::BIGINT,'A', 'G', 'LIKELY_BENIGN',     12.00::NUMERIC(5,2)),
        ('GT-2026-003', 'TP53',  '17', 7674220::BIGINT,  'G', 'A', 'LIKELY_PATHOGENIC', 84.00::NUMERIC(5,2))
) AS v(accession_code, gene_symbol, chromosome, position, ref_allele, alt_allele, clinical_significance, risk_score)
JOIN samples AS s ON s.accession_code = v.accession_code
JOIN sequences AS seq ON seq.sample_id = s.id
ON CONFLICT (sequence_id, chromosome, position, ref_allele, alt_allele) DO NOTHING;

-- GenoTrack Query Performance Benchmark (EXPLAIN ANALYZE)
-- Wrapped in BEGIN; ... ROLLBACK; so synthetic rows leave zero persistent state.
-- Do NOT place this file inside /docker-entrypoint-initdb.d/.

BEGIN;

-- 1. Generate synthetic volume inside this transaction
INSERT INTO labs (code, name, institution, city)
SELECT
    'BENCH-LAB-' || g,
    'Benchmark Lab ' || g,
    'Benchmark Institute',
    'Ankara'
FROM generate_series(1, 10) AS g
ON CONFLICT (code) DO NOTHING;

INSERT INTO donors (external_code, full_name, email, birth_year, biological_sex)
SELECT
    'BENCH-DNR-' || g,
    'Benchmark Donor ' || g,
    'donor' || g || '@bench.local',
    1980 + (g % 25),
    CASE WHEN g % 2 = 0 THEN 'FEMALE' ELSE 'MALE' END
FROM generate_series(1, 500) AS g
ON CONFLICT (external_code) DO NOTHING;

WITH lab_ids AS (
    SELECT array_agg(id ORDER BY id) AS ids FROM labs
),
donor_ids AS (
    SELECT array_agg(id ORDER BY id) AS ids FROM donors
),
collector AS (
    SELECT id FROM users ORDER BY id LIMIT 1
)
INSERT INTO samples (accession_code, lab_id, donor_id, collected_by_user_id, sample_type, collected_at)
SELECT
    'BENCH-SMP-' || g,
    (SELECT ids[1 + (g % array_length(ids, 1))] FROM lab_ids),
    (SELECT ids[1 + (g % array_length(ids, 1))] FROM donor_ids),
    (SELECT id FROM collector),
    'BLOOD',
    now() - ((g % 180) || ' days')::INTERVAL
FROM generate_series(1, 10000) AS g;

-- Generate varied ~512 bp DNA sequences so pg_trgm selectivity is realistic (~0.4% match)
INSERT INTO sequences (sample_id, fasta_header, raw_sequence, gc_content, qc_status)
SELECT
    s.id,
    'Bench header ' || s.id,
    CASE
        WHEN s.id % 250 = 0 THEN
            (
                SELECT string_agg(
                    translate(md5(s.id::text || '-' || c::text), '0123456789abcdef', 'ATCGATCGATCGATCG'),
                    ''
                )
                FROM generate_series(1, 16) AS c
            ) || 'GATTACACCGGTTA'
        ELSE
            (
                SELECT string_agg(
                    translate(md5(s.id::text || '-' || c::text), '0123456789abcdef', 'ATCGATCGATCGATCG'),
                    ''
                )
                FROM generate_series(1, 16) AS c
            )
    END,
    50.00,
    CASE WHEN s.id % 10 = 0 THEN 'FAILED' ELSE 'PASSED' END
FROM samples AS s
WHERE s.accession_code LIKE 'BENCH-SMP-%';

WITH bench_seqs AS (
    SELECT id, row_number() OVER (ORDER BY id) AS rn
    FROM sequences
    WHERE fasta_header LIKE 'Bench header %'
      AND id % 2 = 0
)
INSERT INTO variants (
    sequence_id, gene_symbol, chromosome, position,
    ref_allele, alt_allele, clinical_significance, risk_score
)
SELECT
    bs.id,
    (ARRAY['BRCA1', 'BRCA2', 'TP53', 'CFTR', 'EGFR', 'KRAS'])[1 + ((bs.rn + k) % 6)],
    CASE ((bs.rn + k) % 4)
        WHEN 0 THEN '17'
        WHEN 1 THEN '13'
        WHEN 2 THEN '7'
        ELSE '12'
    END,
    43000000 + (bs.rn * 100) + k,
    'A',
    'G',
    CASE WHEN (bs.rn + k) % 10 = 0 THEN 'PATHOGENIC' ELSE 'UNCERTAIN' END,
    ((bs.rn + k) % 100)::NUMERIC(5,2)
FROM bench_seqs AS bs
CROSS JOIN generate_series(1, 10) AS k;

ANALYZE samples;
ANALYZE sequences;
ANALYZE variants;

-- Q1 BEFORE (force Seq Scan)
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sequence_id, gene_symbol, chromosome, position, ref_allele, alt_allele, clinical_significance
FROM variants
WHERE gene_symbol = 'BRCA1'
  AND chromosome = '17'
  AND position BETWEEN 43050000 AND 43100000
ORDER BY position;

-- Q1 AFTER (idx_variants_gene_chr_pos)
RESET enable_indexscan;
RESET enable_bitmapscan;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sequence_id, gene_symbol, chromosome, position, ref_allele, alt_allele, clinical_significance
FROM variants
WHERE gene_symbol = 'BRCA1'
  AND chromosome = '17'
  AND position BETWEEN 43050000 AND 43100000
ORDER BY position;

-- Q2 BEFORE (force Seq Scan)
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, accession_code, donor_id, sample_type, collected_at
FROM samples
WHERE lab_id = (SELECT id FROM labs ORDER BY id LIMIT 1)
  AND collected_at >= now() - INTERVAL '30 days'
ORDER BY collected_at DESC
LIMIT 50;

-- Q2 AFTER (idx_samples_lab_collected)
RESET enable_indexscan;
RESET enable_bitmapscan;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, accession_code, donor_id, sample_type, collected_at
FROM samples
WHERE lab_id = (SELECT id FROM labs ORDER BY id LIMIT 1)
  AND collected_at >= now() - INTERVAL '30 days'
ORDER BY collected_at DESC
LIMIT 50;

-- Q3 BEFORE (force Seq Scan for failed QC queue)
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sample_id, qc_status, gc_content, created_at
FROM sequences
WHERE qc_status = 'FAILED'
ORDER BY created_at DESC
LIMIT 25;

-- Q3 AFTER (idx_sequences_qc_status)
RESET enable_indexscan;
RESET enable_bitmapscan;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sample_id, qc_status, gc_content, created_at
FROM sequences
WHERE qc_status = 'FAILED'
ORDER BY created_at DESC
LIMIT 25;

-- Q4 BEFORE (force Seq Scan for DNA motif substring)
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sample_id, qc_status, gc_content
FROM sequences
WHERE raw_sequence LIKE '%GATTACACCGGTTA%';

-- Q4 AFTER (idx_sequences_raw_trgm GIN; demonstrates 4-base alphabet 64-trigram selectivity limit on ~512bp DNA)
RESET enable_indexscan;
RESET enable_bitmapscan;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sample_id, qc_status, gc_content
FROM sequences
WHERE raw_sequence LIKE '%GATTACACCGGTTA%';

ROLLBACK;

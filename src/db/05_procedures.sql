-- GenoTrack Stored Procedures (2 atomic workflows)

CREATE OR REPLACE PROCEDURE sp_register_sample_with_sequence(
    IN  p_accession_code       TEXT,
    IN  p_lab_id               BIGINT,
    IN  p_donor_id             BIGINT,
    IN  p_collected_by_user_id BIGINT,
    IN  p_raw_sequence         TEXT,
    IN  p_sample_type          TEXT,
    IN  p_fasta_header         TEXT,
    IN  p_notes                TEXT,
    OUT out_sample_id          BIGINT,
    OUT out_sequence_id        BIGINT,
    OUT out_job_id             BIGINT,
    OUT out_gc_content         NUMERIC
)
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_clean_seq    TEXT;
    v_fasta_header TEXT := NULLIF(btrim(p_fasta_header), '');
    v_first_line   TEXT;
BEGIN
    IF NOT fn_is_valid_dna(p_raw_sequence) THEN
        RAISE EXCEPTION 'Invalid DNA sequence: only A, T, C, G, N bases are allowed'
            USING ERRCODE = '22023';
    END IF;

    v_clean_seq := replace(p_raw_sequence, E'\r', '');
    IF v_fasta_header IS NULL AND v_clean_seq ~ '^>' THEN
        v_first_line   := split_part(v_clean_seq, E'\n', 1);
        v_fasta_header := NULLIF(btrim(substr(v_first_line, 2)), '');
    END IF;

    v_clean_seq := upper(
        regexp_replace(regexp_replace(v_clean_seq, '(^|\n)>[^\n]*', '', 'g'), '\s+', '', 'g')
    );
    out_gc_content := fn_calculate_gc_content(v_clean_seq);

    INSERT INTO samples (accession_code, lab_id, donor_id, collected_by_user_id, sample_type, notes)
    VALUES (
        btrim(p_accession_code),
        p_lab_id,
        p_donor_id,
        p_collected_by_user_id,
        COALESCE(NULLIF(btrim(p_sample_type), ''), 'BLOOD'),
        p_notes
    )
    RETURNING id INTO out_sample_id;

    INSERT INTO sequences (sample_id, fasta_header, raw_sequence, gc_content, qc_status)
    VALUES (out_sample_id, v_fasta_header, v_clean_seq, out_gc_content, 'PENDING')
    RETURNING id INTO out_sequence_id;

    INSERT INTO analysis_jobs (sequence_id, requested_by_user_id, job_type, status)
    VALUES (out_sequence_id, p_collected_by_user_id, 'QC_AND_GC', 'PENDING')
    RETURNING id INTO out_job_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_finalize_qc_review(
    IN  p_sequence_id      BIGINT,
    IN  p_reviewer_user_id BIGINT,
    IN  p_qc_status        TEXT,
    IN  p_qc_notes         TEXT,
    OUT out_updated_jobs   INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
    IF p_qc_status IS NULL OR p_qc_status NOT IN ('PASSED', 'FAILED') THEN
        RAISE EXCEPTION 'Final QC status must be PASSED or FAILED' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_reviewer_user_id AND is_active = TRUE) THEN
        RAISE EXCEPTION 'Reviewer user % not found or inactive', p_reviewer_user_id
            USING ERRCODE = '23503';
    END IF;

    UPDATE sequences
    SET qc_status   = p_qc_status,
        qc_notes    = p_qc_notes,
        reviewed_at = now()
    WHERE id = p_sequence_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sequence % not found', p_sequence_id USING ERRCODE = 'P0002';
    END IF;

    UPDATE analysis_jobs
    SET status              = 'COMPLETED',
        reviewed_by_user_id = p_reviewer_user_id,
        result_summary      = COALESCE(
            NULLIF(btrim(p_qc_notes), ''),
            'QC finalized as ' || p_qc_status
        ),
        completed_at        = now()
    WHERE sequence_id = p_sequence_id
      AND status IN ('PENDING', 'RUNNING');

    GET DIAGNOSTICS out_updated_jobs = ROW_COUNT;
END;
$$;

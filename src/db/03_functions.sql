-- GenoTrack User-Defined Functions (UDFs)

CREATE OR REPLACE FUNCTION fn_is_valid_dna(seq TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_clean TEXT;
BEGIN
    IF seq IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Strip CR, FASTA header lines starting with '>', and all whitespace
    v_clean := replace(seq, E'\r', '');
    v_clean := regexp_replace(v_clean, '(^|\n)>[^\n]*', '', 'g');
    v_clean := regexp_replace(v_clean, '\s+', '', 'g');

    IF v_clean = '' THEN
        RETURN FALSE;
    END IF;

    RETURN v_clean ~ '^[ATCGNatcgn]+$';
END;
$$;

CREATE OR REPLACE FUNCTION fn_calculate_gc_content(seq TEXT)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_clean      TEXT;
    v_gc_count   INTEGER;
    v_acgt_count INTEGER;
BEGIN
    IF seq IS NULL THEN
        RETURN NULL;
    END IF;

    v_clean := replace(seq, E'\r', '');
    v_clean := regexp_replace(v_clean, '(^|\n)>[^\n]*', '', 'g');
    v_clean := upper(regexp_replace(v_clean, '\s+', '', 'g'));

    IF v_clean = '' THEN
        RETURN 0.00;
    END IF;

    IF v_clean !~ '^[ATCGN]+$' THEN
        RAISE EXCEPTION 'Invalid DNA character in sequence' USING ERRCODE = '22023';
    END IF;

    -- Exclude ambiguous 'N' bases from GC denominator; guard against division by zero
    v_gc_count   := char_length(regexp_replace(v_clean, '[^GC]', '', 'g'));
    v_acgt_count := char_length(regexp_replace(v_clean, '[^ATCG]', '', 'g'));

    IF v_acgt_count = 0 THEN
        RETURN 0.00;
    END IF;

    RETURN ROUND((v_gc_count::NUMERIC / v_acgt_count::NUMERIC) * 100.0, 2);
END;
$$;

CREATE OR REPLACE FUNCTION fn_mask_sensitive_text(input_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_trimmed TEXT;
    v_local   TEXT;
    v_domain  TEXT;
    v_dom_lbl TEXT;
    v_dom_tld TEXT;
    v_tokens  TEXT[];
    v_out     TEXT[] := '{}';
    v_tok     TEXT;
BEGIN
    IF input_text IS NULL THEN
        RETURN NULL;
    END IF;

    v_trimmed := btrim(input_text);
    IF v_trimmed = '' THEN
        RETURN '';
    END IF;

    IF v_trimmed ~ '^[^@\s]+@[^@\s]+$' THEN
        v_local  := split_part(v_trimmed, '@', 1);
        v_domain := split_part(v_trimmed, '@', 2);
        v_local  := CASE
            WHEN char_length(v_local) <= 1 THEN '*'
            ELSE left(v_local, 1) || '****'
        END;

        IF position('.' IN v_domain) > 1 THEN
            v_dom_lbl := split_part(v_domain, '.', 1);
            v_dom_tld := substr(v_domain, char_length(v_dom_lbl) + 1);
            v_domain  := CASE
                WHEN char_length(v_dom_lbl) <= 1 THEN '*'
                ELSE left(v_dom_lbl, 1) || '****'
            END || v_dom_tld;
        ELSE
            v_domain := '****';
        END IF;

        RETURN v_local || '@' || v_domain;
    END IF;

    v_tokens := regexp_split_to_array(v_trimmed, '\s+');
    FOREACH v_tok IN ARRAY v_tokens LOOP
        IF char_length(v_tok) <= 1 THEN
            v_out := array_append(v_out, '*');
        ELSE
            v_out := array_append(v_out, left(v_tok, 1) || '****');
        END IF;
    END LOOP;

    RETURN array_to_string(v_out, ' ');
END;
$$;

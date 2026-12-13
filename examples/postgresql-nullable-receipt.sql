\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE old_receipts (
    tenant_id integer NOT NULL,
    location_id integer,
    request_id text NOT NULL,
    service_code text NOT NULL,
    CONSTRAINT old_receipt_scope UNIQUE (tenant_id, location_id, request_id)
);

CREATE TEMP TABLE booking_receipts (
    tenant_id integer NOT NULL,
    location_id integer,
    request_id text NOT NULL,
    service_code text NOT NULL,
    CONSTRAINT receipt_scope UNIQUE NULLS NOT DISTINCT (tenant_id, location_id, request_id)
);

DO $lab$
DECLARE
    inserted integer;
    original_code text;
BEGIN
    INSERT INTO old_receipts VALUES (1, NULL, 'req-01', 'cut'), (1, NULL, 'req-01', 'cut')
        ON CONFLICT ON CONSTRAINT old_receipt_scope DO NOTHING;
    IF (SELECT count(*) FROM old_receipts) <> 2 THEN
        RAISE EXCEPTION 'Expected ordinary UNIQUE to allow both NULL-scope rows';
    END IF;

    INSERT INTO booking_receipts VALUES (1, NULL, 'req-01', 'cut')
        ON CONFLICT ON CONSTRAINT receipt_scope DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> 1 THEN
        RAISE EXCEPTION 'Expected the first receipt to be inserted';
    END IF;

    INSERT INTO booking_receipts VALUES (1, NULL, 'req-01', 'cut')
        ON CONFLICT ON CONSTRAINT receipt_scope DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> 0 THEN
        RAISE EXCEPTION 'Retry created another NULL-scope receipt';
    END IF;

    INSERT INTO booking_receipts VALUES (1, NULL, 'req-01', 'colour')
        ON CONFLICT ON CONSTRAINT receipt_scope DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> 0 THEN
        RAISE EXCEPTION 'A reused key overwrote or duplicated the original receipt';
    END IF;

    SELECT service_code INTO STRICT original_code
      FROM booking_receipts
     WHERE tenant_id = 1 AND location_id IS NOT DISTINCT FROM NULL::integer
       AND request_id = 'req-01';
    IF original_code IS DISTINCT FROM 'cut' THEN
        RAISE EXCEPTION 'Expected original payload for exact replay or mismatch detection';
    END IF;

    INSERT INTO booking_receipts VALUES
        (1, 10, 'req-01', 'cut'),
        (1, 11, 'req-01', 'cut'),
        (2, NULL, 'req-01', 'cut'),
        (1, NULL, 'req-02', 'cut')
        ON CONFLICT ON CONSTRAINT receipt_scope DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> 4 OR (SELECT count(*) FROM booking_receipts) <> 5 THEN
        RAISE EXCEPTION 'Distinct tenant, scope or request identities were lost';
    END IF;

    RAISE NOTICE 'Nullable receipt PASS: duplicate 2 vs 1; mismatch preserves cut; 4 distinct identities accepted';
END;
$lab$;

ROLLBACK;

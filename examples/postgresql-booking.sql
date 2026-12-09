\set ON_ERROR_STOP on
\if :{?training_ephemeral}
\else
\echo Use the isolated training harness; do not run this file against an existing database.
\quit 3
\endif

BEGIN;
CREATE SCHEMA booking_lab;
SET LOCAL search_path = booking_lab, pg_catalog;

CREATE TABLE room (
  room_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE reservation (
  reservation_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room(room_id),
  starts_at timestamptz NOT NULL,
  guest_ref text NOT NULL CHECK (btrim(guest_ref) <> ''),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled'))
);

-- Exact-start uniqueness only. For arbitrary intervals, model the interval and
-- choose an exclusion constraint or another concurrency-safe overlap policy.
CREATE UNIQUE INDEX reservation_confirmed_slot
  ON reservation (room_id, starts_at) WHERE status = 'confirmed';

INSERT INTO room (name) VALUES ('Atlas'), ('Beacon'), ('Cedar');
INSERT INTO reservation (room_id, starts_at, guest_ref, status) VALUES
  (1, '2030-01-02 08:00+00', 'synthetic-A', 'confirmed'),
  (1, '2030-01-02 09:00+00', 'synthetic-B', 'confirmed'),
  (1, '2030-01-02 08:00+00', 'synthetic-C', 'cancelled'),
  (2, '2030-01-02 08:00+00', 'synthetic-D', 'confirmed');

CREATE VIEW room_booking_counts AS
SELECT r.name, count(b.reservation_id) AS confirmed
FROM room AS r
LEFT JOIN reservation AS b ON r.room_id = b.room_id AND b.status = 'confirmed'
GROUP BY r.room_id, r.name;

CREATE VIEW room_booking_order AS
SELECT reservation_id, room_id, starts_at,
  row_number() OVER (PARTITION BY room_id ORDER BY starts_at, reservation_id) AS position
FROM reservation
WHERE status = 'confirmed';

DO $$
DECLARE c bigint[];
BEGIN
  SELECT array_agg(confirmed ORDER BY name) INTO c FROM room_booking_counts;
  IF c IS DISTINCT FROM ARRAY[2, 1, 0]::bigint[] THEN RAISE EXCEPTION 'Bad LEFT JOIN counts: %', c; END IF;
  IF (SELECT count(*) FROM room_booking_order WHERE position = 1) <> 2 THEN
    RAISE EXCEPTION 'Expected exactly one first booking for each occupied room';
  END IF;
  BEGIN
    INSERT INTO reservation (room_id, starts_at, guest_ref)
      VALUES (1, '2030-01-02 08:00+00', 'rejected');
    RAISE EXCEPTION 'Double booking was accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO reservation (room_id, starts_at, guest_ref)
      VALUES (999, '2030-01-02 08:00+00', 'rejected');
    RAISE EXCEPTION 'Orphan booking was accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END $$;

-- Foundation: catch the expected constraint class, then prove failed changes
-- did not persist. The EXCEPTION block rolls back its own database writes.
DO $$
DECLARE rolled_back_room bigint;
BEGIN
  BEGIN
    INSERT INTO room (name) VALUES ('Rollback fixture')
      RETURNING room_id INTO rolled_back_room;
    INSERT INTO reservation (room_id, starts_at, guest_ref)
      VALUES (rolled_back_room, '2030-01-02 11:00+00', '   ');
    RAISE EXCEPTION 'Blank guest reference was accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  IF EXISTS (SELECT FROM room WHERE name = 'Rollback fixture') THEN
    RAISE EXCEPTION 'Room survived the failed reservation block';
  END IF;

  BEGIN
    INSERT INTO reservation (room_id, starts_at, guest_ref)
      VALUES (1, '2030-01-02 11:00+00', NULL);
    RAISE EXCEPTION 'Missing guest reference was accepted';
  EXCEPTION WHEN not_null_violation THEN
    NULL;
  END;

  BEGIN
    DELETE FROM room WHERE room_id = 1;
    RAISE EXCEPTION 'Referenced room deletion was accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  IF NOT EXISTS (SELECT FROM room WHERE room_id = 1) THEN
    RAISE EXCEPTION 'Referenced room no longer exists';
  END IF;
END $$;

-- An expand/backfill/validate migration in miniature. A real backfill may need
-- small resumable batches, dual-compatible writers, lock/statement timeouts,
-- and explicit release gates. Do not run a long backfill inside a deploy transaction.
ALTER TABLE reservation ADD COLUMN source text;
UPDATE reservation SET source = 'backfill' WHERE source IS NULL;
ALTER TABLE reservation ADD CONSTRAINT reservation_source_present
  CHECK (source IS NOT NULL) NOT VALID;
ALTER TABLE reservation VALIDATE CONSTRAINT reservation_source_present;
ALTER TABLE reservation ALTER COLUMN source SET NOT NULL;
ALTER TABLE reservation ALTER COLUMN source SET DEFAULT 'lab-web';
COMMIT;

ANALYZE booking_lab.reservation;
EXPLAIN (ANALYZE, BUFFERS)
SELECT reservation_id, starts_at FROM booking_lab.reservation
WHERE room_id = 1 AND status = 'confirmed'
ORDER BY starts_at, reservation_id;
SELECT * FROM booking_lab.room_booking_counts ORDER BY name;

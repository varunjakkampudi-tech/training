-- Run only in a disposable PostgreSQL 17 training database.
BEGIN;
CREATE TEMP TABLE lab_slots (slot_id integer PRIMARY KEY);
CREATE TEMP TABLE lab_imported_bookings (slot_id integer);
INSERT INTO lab_slots VALUES (1), (2), (3);
INSERT INTO lab_imported_bookings VALUES (2), (2), (NULL);

DO $lab$
DECLARE
  dropped integer[];
  available integer[];
  filtered integer[];
  all_available integer[];
BEGIN
  SELECT ARRAY(SELECT s.slot_id FROM lab_slots s
    WHERE s.slot_id NOT IN (SELECT b.slot_id FROM lab_imported_bookings b)
    ORDER BY s.slot_id) INTO dropped;
  SELECT ARRAY(SELECT s.slot_id FROM lab_slots s
    WHERE NOT EXISTS (SELECT 1 FROM lab_imported_bookings b WHERE b.slot_id = s.slot_id)
    ORDER BY s.slot_id) INTO available;
  SELECT ARRAY(SELECT s.slot_id FROM lab_slots s
    WHERE s.slot_id NOT IN (
      SELECT b.slot_id FROM lab_imported_bookings b WHERE b.slot_id IS NOT NULL)
    ORDER BY s.slot_id) INTO filtered;

  IF dropped IS DISTINCT FROM ARRAY[]::integer[] OR
     available IS DISTINCT FROM ARRAY[1,3] OR filtered IS DISTINCT FROM ARRAY[1,3] THEN
    RAISE EXCEPTION 'unexpected anti-join results: naive=%, exists=%, filtered=%',
      dropped, available, filtered;
  END IF;

  -- Empty input is a boundary case, not a signal to hide all slots.
  DELETE FROM lab_imported_bookings;
  SELECT ARRAY(SELECT s.slot_id FROM lab_slots s
    WHERE NOT EXISTS (SELECT 1 FROM lab_imported_bookings b WHERE b.slot_id = s.slot_id)
    ORDER BY s.slot_id) INTO all_available;
  IF all_available IS DISTINCT FROM ARRAY[1,2,3] THEN
    RAISE EXCEPTION 'empty input must make all slots available, got %', all_available;
  END IF;
  RAISE NOTICE 'PASS: naive=%, exists=%, filtered=%, empty=%',
    dropped, available, filtered, all_available;
END $lab$;
ROLLBACK;

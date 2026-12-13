\set ON_ERROR_STOP on
-- Run in one session on a disposable PostgreSQL 17 database.
BEGIN;
CREATE TEMP TABLE training_plan_bookings (
  id integer NOT NULL,
  status text NOT NULL
) ON COMMIT DROP;
INSERT INTO training_plan_bookings
SELECT i, CASE WHEN i % 1000 = 0 THEN 'pending' ELSE 'closed' END
FROM generate_series(1, 50000) AS rows(i);
CREATE INDEX training_pending_idx ON training_plan_bookings (id)
WHERE status = 'pending';
ANALYZE training_plan_bookings;

PREPARE training_any_status(text, integer) AS
SELECT id FROM training_plan_bookings WHERE status = $1 AND id >= $2
ORDER BY id LIMIT 3;
PREPARE training_pending_only(integer) AS
SELECT id FROM training_plan_bookings WHERE status = 'pending' AND id >= $1
ORDER BY id LIMIT 3;

DO $lab$
DECLARE
  custom_plan jsonb;
  generic_plan jsonb;
  fixed_plan jsonb;
  found_id integer;
  all_pending_ids integer[] := ARRAY[]::integer[];
  fixed_pending_ids integer[] := ARRAY[]::integer[];
  closed_ids integer[] := ARRAY[]::integer[];
BEGIN
  SET LOCAL plan_cache_mode = force_custom_plan;
  EXECUTE $$EXPLAIN (FORMAT JSON) EXECUTE training_any_status('pending', 1)$$
    INTO custom_plan;
  SET LOCAL plan_cache_mode = force_generic_plan;
  EXECUTE $$EXPLAIN (FORMAT JSON) EXECUTE training_any_status('pending', 1)$$
    INTO generic_plan;
  EXECUTE $$EXPLAIN (FORMAT JSON) EXECUTE training_pending_only(1)$$
    INTO fixed_plan;

  IF NOT jsonb_path_exists(custom_plan,
      '$.**."Index Name" ? (@ == "training_pending_idx")') THEN
    RAISE EXCEPTION 'Custom pending plan did not use the partial index: %', custom_plan;
  END IF;
  IF jsonb_path_exists(generic_plan, '$.**."Index Name" ? (@ == "training_pending_idx")') THEN
    RAISE EXCEPTION 'Generic any-status plan unexpectedly used the index: %', generic_plan;
  END IF;
  IF NOT jsonb_path_exists(fixed_plan, '$.**."Index Name" ? (@ == "training_pending_idx")') THEN
    RAISE EXCEPTION 'Generic pending-only plan did not use the partial index: %', fixed_plan;
  END IF;

  FOR found_id IN EXECUTE $$EXECUTE training_any_status('pending', 1)$$ LOOP
    all_pending_ids := array_append(all_pending_ids, found_id);
  END LOOP;
  FOR found_id IN EXECUTE $$EXECUTE training_pending_only(1)$$ LOOP
    fixed_pending_ids := array_append(fixed_pending_ids, found_id);
  END LOOP;
  FOR found_id IN EXECUTE $$EXECUTE training_any_status('closed', 1)$$ LOOP
    closed_ids := array_append(closed_ids, found_id);
  END LOOP;
  IF all_pending_ids IS DISTINCT FROM ARRAY[1000, 2000, 3000]
     OR fixed_pending_ids IS DISTINCT FROM all_pending_ids
     OR closed_ids IS DISTINCT FROM ARRAY[1, 2, 3] THEN
    RAISE EXCEPTION 'Unexpected results: generic pending %, fixed pending %, generic closed %',
      all_pending_ids, fixed_pending_ids, closed_ids;
  END IF;
  RAISE NOTICE 'PASS: custom pending and generic pending-only use the index; generic any-status cannot.';
END
$lab$;

EXPLAIN (COSTS OFF) EXECUTE training_any_status('pending', 1);
EXPLAIN (COSTS OFF) EXECUTE training_pending_only(1);
EXECUTE training_any_status('pending', 1);
EXECUTE training_pending_only(1);
DEALLOCATE training_any_status;
DEALLOCATE training_pending_only;
ROLLBACK;

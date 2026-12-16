"""Verify competing queue claims in the existing disposable PostgreSQL 17 harness."""

from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory

harness = run_path(str(Path(__file__).with_name("postgresql-overlap.py")))
CLAIM = """
WITH candidate AS (
    SELECT id FROM training_queue
    WHERE claimed_by IS NULL
    ORDER BY id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
UPDATE training_queue AS q SET claimed_by = '{worker}'
FROM candidate WHERE q.id = candidate.id
RETURNING q.id;
"""


def main():
    if not __debug__:
        raise SystemExit("Run this exercise without Python optimization; assertions verify isolation and claims.")
    with TemporaryDirectory(prefix="training-pg-queue-") as directory:
        with harness["isolated_cluster"](Path(directory).resolve()) as (command, env, query):
            query("""
                CREATE TABLE training_queue (id integer PRIMARY KEY, claimed_by text);
                INSERT INTO training_queue (id) VALUES (1), (2);
            """)
            with harness["client"](command, env, "training_queue_first") as first:
                assert harness["read_notice"](
                    first, "BEGIN; " + CLAIM.format(worker="first")
                ) == "1", "Worker A did not hold the first row"
                assert query(CLAIM.format(worker="second")) == "2", "Worker B did not skip A's claim"
                assert query(CLAIM.format(worker="third")) == "", "Uncommitted row was claimable"
                assert harness["read_notice"](first, "ROLLBACK; SELECT 'rolled back';") == "rolled back"
                assert query(CLAIM.format(worker="third")) == "1", "Rollback did not release the claim"
            assert query("SELECT id || ':' || claimed_by FROM training_queue ORDER BY id;") == "1:third\n2:second"
    print("PASS: atomic distinct claims, empty while locked, available after rollback.")


if __name__ == "__main__":
    main()

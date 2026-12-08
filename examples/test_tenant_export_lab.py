import csv
import sqlite3
from io import StringIO
import unittest

from tenant_export_lab import demo_connection, download, enqueue, run_job


class TenantExportTests(unittest.TestCase):
    def setUp(self):
        self.db = demo_connection()
        self.addCleanup(self.db.close)

    def test_same_project_and_actor_ids_are_still_tenant_scoped(self):
        north = enqueue(self.db, "north", "employee", "weekly")
        south = enqueue(self.db, "south", "employee", "weekly")
        self.assertNotEqual(north, south)
        self.assertEqual(run_job(self.db, north), "ready")
        self.assertEqual(run_job(self.db, south), "ready")
        for tenant, job in (("north", north), ("south", south)):
            result = download(self.db, tenant, "employee", job)
            self.assertEqual(list(csv.reader(StringIO(result)))[1], ["weekly", tenant.title() + " weekly"])
        self.assertIsNone(download(self.db, "south", "employee", north))
        self.assertIsNone(download(self.db, "north", "reviewer", north))

    def change_membership(self, enabled):
        with self.db:
            self.db.execute(
                "UPDATE members SET revision=revision+1, enabled=? WHERE tenant=? AND actor=?",
                (enabled, "north", "employee"),
            )

    def test_revocation_before_worker_run_creates_no_result(self):
        job = enqueue(self.db, "north", "employee", "weekly")
        self.change_membership(0)
        self.assertEqual(run_job(self.db, job), "denied")
        self.assertIsNone(download(self.db, "north", "employee", job))
        self.assertEqual(self.db.execute("SELECT count(*) FROM results").fetchone(), (0,))

    def test_regrant_never_resurrects_a_queued_or_completed_old_job(self):
        old_ready = enqueue(self.db, "north", "employee", "weekly")
        self.assertEqual(run_job(self.db, old_ready), "ready")
        old_queued = enqueue(self.db, "north", "employee", "weekly")
        self.change_membership(0)
        self.assertIsNone(download(self.db, "north", "employee", old_ready))
        self.change_membership(1)
        self.assertEqual(run_job(self.db, old_queued), "denied")
        self.assertIsNone(download(self.db, "north", "employee", old_ready))
        fresh = enqueue(self.db, "north", "employee", "weekly")
        self.assertEqual(run_job(self.db, fresh), "ready")
        self.assertIn("North weekly", download(self.db, "north", "employee", fresh))

    def test_failed_result_write_does_not_make_a_job_ready(self):
        job = enqueue(self.db, "north", "employee", "weekly")
        self.db.execute("CREATE TRIGGER fail_result BEFORE INSERT ON results "
                        "BEGIN SELECT RAISE(ABORT, 'storage unavailable'); END")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "storage unavailable"):
            run_job(self.db, job)
        self.assertEqual(self.db.execute("SELECT state FROM jobs WHERE id=?", (job,)).fetchone(), ("queued",))
        self.assertIsNone(download(self.db, "north", "employee", job))

    def test_repeat_delivery_is_idempotent_and_missing_job_does_nothing(self):
        self.assertIsNone(enqueue(self.db, "north", "absent", "weekly"))
        self.assertIsNone(enqueue(self.db, "north", "employee", "absent"))
        self.assertEqual(run_job(self.db, 999), "missing")
        job = enqueue(self.db, "north", "employee", "weekly")
        self.assertEqual(run_job(self.db, job), "ready")
        self.assertEqual(run_job(self.db, job), "unchanged")
        self.assertEqual(self.db.execute("SELECT count(*) FROM results").fetchone(), (1,))

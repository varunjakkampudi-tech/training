"""Runnable SQLite check for a portable conditional UPSERT."""
import os
import sqlite3
import unittest


UPSERT = """
INSERT INTO projection (booking_id, source_version, status)
VALUES (?, ?, ?)
ON CONFLICT (booking_id) DO UPDATE
SET source_version = excluded.source_version, status = excluded.status
WHERE excluded.source_version > projection.source_version
"""


class VersionedProjectionTests(unittest.TestCase):
    def test_replay_and_out_of_order_event_cannot_rewind_projection(self):
        with sqlite3.connect(":memory:") as db:
            db.execute("""
                CREATE TABLE projection (
                    booking_id TEXT PRIMARY KEY NOT NULL,
                    source_version INTEGER NOT NULL,
                    status TEXT NOT NULL
                )
            """)
            statement = UPSERT
            if os.environ.get("UNGUARDED_UPSERT") == "1":
                statement = UPSERT.partition("WHERE")[0]
            rows = [
                ("booking-a", 2, "confirmed"),
                ("booking-b", 1, "pending"),
                ("booking-a", 1, "pending"),
            ]
            for event in rows:
                db.execute(statement, event)
            self.assertEqual(
                db.execute("SELECT * FROM projection ORDER BY booking_id").fetchall(),
                [("booking-a", 2, "confirmed"), ("booking-b", 1, "pending")],
            )
            self.assertEqual(
                db.execute(statement, ("booking-a", 2, "confirmed")).rowcount, 0
            )
            db.execute(statement, ("booking-a", 3, "cancelled"))
            self.assertEqual(
                db.execute("SELECT * FROM projection WHERE booking_id = 'booking-a'").fetchone(),
                ("booking-a", 3, "cancelled"),
            )


if __name__ == "__main__":
    unittest.main()

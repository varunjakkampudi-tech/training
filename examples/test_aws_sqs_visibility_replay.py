import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

from aws_sqs_visibility_replay import BeforeCommit, KeyConflict, apply_restock, initialize, stock_count


class VisibilityReplayTests(unittest.TestCase):
    def setUp(self):
        store = tempfile.TemporaryDirectory()
        self.addCleanup(store.cleanup)
        self.db = Path(store.name) / "restock.sqlite"
        initialize(self.db)

    def test_lost_ack_after_commit_reopens_db_and_does_not_repeat_effect(self):
        self.assertEqual(apply_restock(self.db, "delivery-17", "shirt", 3), "applied")
        # Scripted visibility expiry: a new delivery/receipt handle after the lost ack.
        replay = apply_restock(self.db, "delivery-17", "shirt", 3)
        self.assertEqual(stock_count(self.db, "shirt"), 3)
        self.assertEqual(replay, "duplicate")

    def test_abort_before_commit_rolls_back_effect_and_receipt(self):
        with self.assertRaises(BeforeCommit):
            apply_restock(self.db, "delivery-17", "shirt", 3, interrupt=True)
        self.assertEqual(stock_count(self.db, "shirt"), 0)
        self.assertEqual(apply_restock(self.db, "delivery-17", "shirt", 3), "applied")
        self.assertEqual(stock_count(self.db, "shirt"), 3)

    def test_overlapping_deliveries_have_exactly_one_commit(self):
        starting = Barrier(2, timeout=5)
        def consume():
            starting.wait()
            return apply_restock(self.db, "delivery-17", "shirt", 3)
        with ThreadPoolExecutor(max_workers=2) as pool:
            left, right = pool.submit(consume), pool.submit(consume)
            self.assertCountEqual([left.result(10), right.result(10)], ["applied", "duplicate"])
        self.assertEqual(stock_count(self.db, "shirt"), 3)

    def test_changed_payload_is_rejected_but_distinct_approved_event_applies(self):
        apply_restock(self.db, "delivery-17", "shirt", 3)
        with self.assertRaises(KeyConflict):
            apply_restock(self.db, "delivery-17", "shirt", 4)
        self.assertEqual(apply_restock(self.db, "delivery-18", "shirt", 1), "applied")
        self.assertEqual(stock_count(self.db, "shirt"), 4)


if __name__ == "__main__":
    unittest.main()

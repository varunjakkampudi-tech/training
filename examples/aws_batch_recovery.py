"""Offline model of one SQS Standard batch and a durable unique receipt."""
import sqlite3
import unittest


def handle(records, db, interrupt_after_commit=False):
    failures = []
    for message_id, order_id, ready in records:
        if not ready:
            failures.append({"itemIdentifier": message_id})
            continue
        with db:
            db.execute("INSERT INTO receipts VALUES (?) ON CONFLICT DO NOTHING", (order_id,))
        if interrupt_after_commit:
            raise TimeoutError("Receipt committed before the response was returned")
    return {"batchItemFailures": failures}


class BatchRecovery(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE receipts (order_id TEXT PRIMARY KEY)")

    def receipts(self):
        return self.db.execute("SELECT order_id FROM receipts ORDER BY order_id").fetchall()

    def test_only_failed_message_is_reported(self):
        self.assertEqual(
            handle([("m1", "o1", True), ("m2", "o2", False)], self.db),
            {"batchItemFailures": [{"itemIdentifier": "m2"}]},
        )
        self.assertEqual(self.receipts(), [("o1",)])
        self.assertEqual(handle([("m2", "o2", True)], self.db), {"batchItemFailures": []})
        self.assertEqual(self.receipts(), [("o1",), ("o2",)])

    def test_redelivery_after_timeout_preserves_one_receipt(self):
        with self.assertRaises(TimeoutError):
            handle([("m1", "o1", True)], self.db, interrupt_after_commit=True)
        handle([("m1", "o1", True), ("m3", "o1", True)], self.db)
        self.assertEqual(self.receipts(), [("o1",)])


if __name__ == "__main__":
    unittest.main()

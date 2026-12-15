"""Exercise SQLite savepoint visibility on a disposable database."""
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path


class SavepointBoundaryTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        path = Path(directory) / "orders.sqlite"
        self.writer, self.reader = (
            self.enterContext(closing(sqlite3.connect(path, isolation_level=None)))
            for _ in range(2)
        )
        self.writer.execute("CREATE TABLE events (name TEXT PRIMARY KEY)")

    def write(self, name):
        self.writer.execute("INSERT INTO events VALUES (?)", (name,))

    def names(self, connection):
        return [row[0] for row in connection.execute("SELECT name FROM events ORDER BY name")]

    def test_release_inside_begin_neither_publishes_nor_survives_rollback(self):
        self.writer.execute("BEGIN")
        self.writer.execute("SAVEPOINT shipment")
        self.write("shipment")
        self.writer.execute("RELEASE shipment")
        self.assertEqual(self.names(self.writer), ["shipment"])
        self.assertEqual(self.names(self.reader), [])
        self.writer.execute("ROLLBACK")
        self.assertEqual(self.names(self.reader), [])

    def test_rollback_to_preserves_batch_and_leaves_named_savepoint_active(self):
        self.writer.execute("BEGIN")
        self.write("order")
        self.writer.execute("SAVEPOINT shipment")
        self.write("invalid shipment")
        self.writer.execute("ROLLBACK TO shipment")
        self.write("corrected shipment")
        self.writer.execute("RELEASE shipment")
        self.assertEqual(self.names(self.reader), [])
        self.writer.execute("COMMIT")
        self.assertEqual(self.names(self.reader), ["corrected shipment", "order"])

    def test_releasing_outermost_savepoint_publishes_transaction(self):
        self.writer.execute("SAVEPOINT shipment")
        self.write("shipment")
        self.assertEqual(self.names(self.reader), [])
        self.writer.execute("RELEASE shipment")
        self.assertEqual(self.names(self.reader), ["shipment"])


if __name__ == "__main__":
    unittest.main()

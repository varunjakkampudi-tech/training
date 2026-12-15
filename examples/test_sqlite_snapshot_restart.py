"""Two local WAL connections reproduce a stale read-to-write upgrade."""
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest


def reserve(conn):
    """Atomically decrement stock only when a unit remains."""
    conn.execute("BEGIN")
    try:
        changed = conn.execute(
            "UPDATE inventory SET remaining = remaining - 1 WHERE remaining > 0"
        ).rowcount
        conn.commit()
        return changed == 1
    except sqlite3.Error:
        conn.rollback()
        raise


class SnapshotRestartTest(unittest.TestCase):
    def test_losing_reader_must_restart_and_respect_new_stock(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "synthetic.sqlite"
            with closing(sqlite3.connect(db, isolation_level=None, timeout=0)) as a, \
                 closing(sqlite3.connect(db, isolation_level=None, timeout=0)) as b:
                self.assertEqual(a.execute("PRAGMA journal_mode=WAL").fetchone()[0], "wal")
                a.execute("CREATE TABLE inventory (remaining INTEGER NOT NULL)")
                a.execute("INSERT INTO inventory VALUES (1)")
                a.execute("BEGIN")
                self.assertEqual(a.execute("SELECT remaining FROM inventory").fetchone(), (1,))
                self.assertTrue(reserve(b))
                self.assertEqual(a.execute("SELECT remaining FROM inventory").fetchone(), (1,))
                for _ in range(2):
                    with self.assertRaises(sqlite3.OperationalError) as rejected:
                        a.execute("UPDATE inventory SET remaining = remaining - 1")
                    self.assertEqual(rejected.exception.sqlite_errorname, "SQLITE_BUSY_SNAPSHOT")
                a.rollback()
                self.assertFalse(reserve(a))
                self.assertEqual(a.execute("SELECT remaining FROM inventory").fetchone(), (0,))


if __name__ == "__main__":
    unittest.main()

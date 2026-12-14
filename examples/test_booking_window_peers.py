"""Execute a window-frame counterexample in Python's embedded SQLite."""
import sqlite3
import unittest

EVENTS = [(2, 'A', 10, -10), (1, 'A', 10, 50), (3, 'A', 11, 20),
          (4, 'B', 10, 5)]
CORRECT = """SELECT id, SUM(delta) OVER (
  PARTITION BY account ORDER BY booked_at, id
  ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
  FROM ledger ORDER BY id"""
DEFAULT_FRAME = """SELECT id, SUM(delta) OVER (
  PARTITION BY account ORDER BY booked_at)
  FROM ledger ORDER BY id"""


class BookingWindowPeers(unittest.TestCase):
    def measure(self, rows, query):
        db = sqlite3.connect(':memory:')
        try:
            db.execute('CREATE TABLE ledger(id INTEGER PRIMARY KEY, account TEXT, '
                       'booked_at INTEGER, delta INTEGER)')
            db.executemany('INSERT INTO ledger VALUES (?, ?, ?, ?)', rows)
            return db.execute(query).fetchall()
        finally:
            db.close()

    def test_each_event_has_its_own_running_total(self):
        expected = [(1, 50), (2, 40), (3, 60), (4, 5)]
        for rows in [EVENTS, list(reversed(EVENTS))]:
            self.assertEqual(self.measure(rows, CORRECT), expected)

    def test_default_frame_includes_timestamp_peers(self):
        self.assertEqual(self.measure(EVENTS, DEFAULT_FRAME),
                         [(1, 40), (2, 40), (3, 60), (4, 5)])


if __name__ == '__main__':
    unittest.main()

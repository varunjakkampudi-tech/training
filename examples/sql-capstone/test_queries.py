import sqlite3
import unittest
from pathlib import Path


class TestSqlCapstone(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(Path(__file__).with_name("schema.sql").read_text())
        self.db.executemany("INSERT INTO users(id,email) VALUES (?,?)", [(1, "a@example.com"), (2, "b@example.com")])
        self.db.executemany(
            "INSERT INTO orders(id,user_id,status,total_cents,created_at) VALUES (?,?,?,?,?)",
            [(1, 1, "paid", 1000, "2026-12-01"), (2, 1, "paid", 500, "2026-12-02"), (3, 2, "pending", 700, "2026-12-03")],
        )

    def test_join_aggregate_no_fanout(self):
        rows = self.db.execute(
            """SELECT u.email, COUNT(o.id), COALESCE(SUM(o.total_cents),0)
               FROM users u LEFT JOIN orders o ON o.user_id=u.id AND o.status='paid'
               GROUP BY u.id ORDER BY u.id"""
        ).fetchall()
        self.assertEqual(rows, [("a@example.com", 2, 1500), ("b@example.com", 0, 0)])

    def test_window_rank_and_keyset(self):
        rows = self.db.execute(
            """SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) rn
               FROM orders ORDER BY user_id, rn"""
        ).fetchall()
        self.assertEqual(rows[0], (2, 1))
        page = self.db.execute(
            "SELECT id FROM orders WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT 2",
            ("2026-12-03", 3),
        ).fetchall()
        self.assertEqual(page, [(2,), (1,)])

    def test_constraints_and_parameterized(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO orders(id,user_id,status,total_cents,created_at) VALUES (9,1,'paid',-5,'2026-12-04')")
        self.assertEqual(self.db.execute("SELECT id FROM users WHERE email=?", ("a@example.com' OR 1=1 --",)).fetchall(), [])


if __name__ == "__main__":
    unittest.main()

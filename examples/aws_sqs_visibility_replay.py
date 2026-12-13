"""Offline SQS timing exercise; the database is real, delivery times are not."""
import sqlite3
from contextlib import closing


class KeyConflict(ValueError):
    """The same event key was reused for a different business operation."""


class BeforeCommit(RuntimeError):
    """A test-only interruption after applying the effect, before commit."""


def initialize(path):
    with closing(sqlite3.connect(path)) as db, db:
        db.executescript("""
            CREATE TABLE processed (
                event_key TEXT PRIMARY KEY NOT NULL,
                item TEXT NOT NULL,
                quantity INTEGER NOT NULL
            );
            CREATE TABLE stock (
                item TEXT PRIMARY KEY NOT NULL,
                quantity INTEGER NOT NULL
            );
        """)


def apply_restock(path, event_key, item, quantity, *, interrupt=False):
    """Commit one SQL effect and its receipt before acknowledging a delivery."""
    if not event_key or not item or type(quantity) is not int or quantity <= 0:
        raise ValueError("a stable key, item, and positive integer quantity are required")
    with closing(sqlite3.connect(path)) as db, db:
        # Serialize writers in this SQLite exercise; each attempt has its own connection.
        db.execute("BEGIN IMMEDIATE")
        prior = db.execute(
            "SELECT item, quantity FROM processed WHERE event_key = ?", (event_key,)
        ).fetchone()
        if prior is not None:
            if prior != (item, quantity):
                raise KeyConflict("event key reused with a different restock")
            return "duplicate"
        db.execute(
            "INSERT INTO processed VALUES (?, ?, ?)", (event_key, item, quantity)
        )
        db.execute("""
            INSERT INTO stock VALUES (?, ?)
            ON CONFLICT(item) DO UPDATE SET quantity = stock.quantity + excluded.quantity
        """, (item, quantity))
        if interrupt:
            raise BeforeCommit("abort both writes")
        return "applied"


def stock_count(path, item):
    with closing(sqlite3.connect(path)) as db:
        row = db.execute("SELECT quantity FROM stock WHERE item = ?", (item,)).fetchone()
        return 0 if row is None else row[0]

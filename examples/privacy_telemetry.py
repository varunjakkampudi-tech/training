"""Purpose-limited support telemetry in a disposable SQLite training database."""
from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

RETENTION_MINUTES = 7 * 24 * 60
OPERATIONS = {"ticket_list", "ticket_open"}
OUTCOMES = {"ok", "unavailable"}


def _time(observed_minute):
    if type(observed_minute) is not int or not 0 <= observed_minute < 2**53:
        raise ValueError("expected a trusted UTC minute")
    return observed_minute


def summary(operation, outcome, latency_ms, *, observed_minute):
    """Only the server supplies these values; callers must not pass request objects."""
    if type(operation) is not str or operation not in OPERATIONS:
        raise ValueError("unknown operation")
    if type(outcome) is not str or outcome not in OUTCOMES:
        raise ValueError("unknown outcome")
    if type(latency_ms) is not int or not 0 <= latency_ms <= 60000:
        raise ValueError("invalid duration")
    bucket = "under-100" if latency_ms < 100 else "100-to-499" if latency_ms < 500 else "500-plus"
    return (_time(observed_minute), operation, outcome, bucket)


def open_store(path):
    db = sqlite3.connect(path)
    try:
        with db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS telemetry (
                    observed_minute INTEGER NOT NULL CHECK(observed_minute >= 0),
                    operation TEXT NOT NULL CHECK(operation IN ('ticket_list','ticket_open')),
                    outcome TEXT NOT NULL CHECK(outcome IN ('ok','unavailable')),
                    latency_band TEXT NOT NULL CHECK(latency_band IN ('under-100','100-to-499','500-plus'))
                )
            """)
            db.execute("CREATE INDEX IF NOT EXISTS telemetry_minute ON telemetry(observed_minute)")
    except BaseException:
        db.close()
        raise
    return db


def ingest(db, observation, *, observed_minute):
    """Project known, typed fields; never serialize, hash, or keep other values."""
    try:
        row = summary(observation["operation"], observation["outcome"],
                      observation["latency_ms"], observed_minute=observed_minute)
    except KeyError:
        raise ValueError("missing required telemetry field") from None
    with db:
        db.execute("INSERT INTO telemetry VALUES (?, ?, ?, ?)", row)


def read_recent(db, *, now_minute):
    now = _time(now_minute)
    return db.execute("""
        SELECT observed_minute, operation, outcome, latency_band
        FROM telemetry WHERE observed_minute > ? AND observed_minute <= ?
        ORDER BY observed_minute DESC, rowid DESC LIMIT 1000
    """, (now - RETENTION_MINUTES, now)).fetchall()


def prune_batch(db, *, now_minute, limit=100):
    if type(limit) is not int or not 1 <= limit <= 1000:
        raise ValueError("expected a batch limit between 1 and 1000")
    cutoff = _time(now_minute) - RETENTION_MINUTES
    with db:
        db.execute("""
            DELETE FROM telemetry WHERE rowid IN (
                SELECT rowid FROM telemetry WHERE observed_minute <= ?
                ORDER BY observed_minute, rowid LIMIT ?
            )
        """, (cutoff, limit))
        return db.execute("SELECT changes()").fetchone()[0]


if __name__ == "__main__":
    with TemporaryDirectory(prefix="training-telemetry-") as directory:
        with closing(open_store(Path(directory) / "synthetic.sqlite")) as db:
            ingest(db, {"operation": "ticket_open", "outcome": "ok", "latency_ms": 275,
                        "ticket_text": "SYNTHETIC_PRIVATE_CONTENT"}, observed_minute=20000)
            print("One permitted record:", read_recent(db, now_minute=20000))
            print("Records pruned at seven days:", prune_batch(db, now_minute=20000 + RETENTION_MINUTES))

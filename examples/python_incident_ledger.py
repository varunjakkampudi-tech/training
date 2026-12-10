"""Import bounded synthetic JSON Lines batches into a local SQLite ledger."""
from __future__ import annotations

import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys
from typing import TextIO

from python_incident_events import InvalidInput, MAX_IDS, read_events

SCHEMA = """
CREATE TABLE IF NOT EXISTS incident_events (
    event_id TEXT PRIMARY KEY NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical'))
)
"""


def import_batch(db: sqlite3.Connection, source: TextIO) -> dict[str, int]:
    """Commit a batch, returning the totals observed in its transaction."""
    totals = {"info": 0, "warning": 0, "critical": 0}
    incoming: set[str] = set()
    # Obtain the write reservation before comparing or inserting any receipts.
    # Other writers wait at this boundary, rather than racing a preflight read.
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute(SCHEMA)
        for event in read_events(source):
            incoming.add(event.event_id)
            if len(incoming) > MAX_IDS:
                raise InvalidInput("too many distinct events for one batch")
            prior = db.execute(
                "SELECT severity FROM incident_events WHERE event_id = ?", (event.event_id,)
            ).fetchone()
            if prior is not None:
                if prior[0] != event.severity:
                    raise InvalidInput("conflicting severities for one event id")
                continue
            db.execute(
                "INSERT INTO incident_events (event_id, severity) VALUES (?, ?)",
                (event.event_id, event.severity),
            )
        for severity, count in db.execute("SELECT severity, COUNT(*) FROM incident_events GROUP BY severity"):
            totals[severity] = count
        db.execute("COMMIT")
    except (InvalidInput, sqlite3.Error, OSError, UnicodeError):
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    return totals


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path, help="SQLite database dedicated to this lab")
    parser.add_argument("source", type=Path, help="synthetic JSON Lines batch")
    args = parser.parse_args()
    try:
        with args.source.open(encoding="utf-8") as source, closing(
            sqlite3.connect(args.database, timeout=1.0, autocommit=True)
        ) as db:
            totals = import_batch(db, source)
    except InvalidInput as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except sqlite3.OperationalError as exc:
        code = getattr(exc, "sqlite_errorcode", None)
        if code is not None and (code & 0xFF) == sqlite3.SQLITE_BUSY:
            print("Ledger is busy; retry the same batch later.", file=sys.stderr)
            return 3
        print("Could not update the local ledger.", file=sys.stderr)
        return 2
    except (sqlite3.Error, OSError, UnicodeError):
        print("Could not read the batch or update the local ledger.", file=sys.stderr)
        return 2
    print(json.dumps(totals, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

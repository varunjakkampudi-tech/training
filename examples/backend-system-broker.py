"""Offline delivery-state lab. Standard library only; run the companion tests."""
from contextlib import closing, contextmanager
import hashlib
import json
import re
import sqlite3

MAX_ATTEMPTS = 3
MAX_REDRIVES = 1
MAX_ROWS = 64
LEASE_TICKS = 5
MAX_CLOCK = 1_000_000_000
LAST_CLAIM = MAX_CLOCK - LEASE_TICKS

QUEUE = """
CREATE TABLE IF NOT EXISTS logical_clock (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_tick INTEGER NOT NULL
);
INSERT OR IGNORE INTO logical_clock VALUES(1,0);
CREATE TABLE IF NOT EXISTS delivery (
  event_id TEXT PRIMARY KEY, payload TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('ready','leased','acked','dead')),
  due INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0,
  token INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
  redrives INTEGER NOT NULL DEFAULT 0, reason TEXT
);
CREATE TABLE IF NOT EXISTS replay_audit (
  event_id TEXT NOT NULL, generation INTEGER NOT NULL, at_tick INTEGER NOT NULL,
  PRIMARY KEY(event_id, generation)
);
"""
INBOX = """
CREATE TABLE IF NOT EXISTS receipt (event_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projection (
  ticket TEXT PRIMARY KEY, notifications INTEGER NOT NULL
);
"""


class IdentityConflict(ValueError):
    """An existing identity cannot acquire different contents."""


@contextmanager
def transaction(path):
    db = sqlite3.connect(path, timeout=2, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


def initialize(queue, inbox):
    if queue.resolve() == inbox.resolve():
        raise ValueError("use distinct files to expose the commit/ack gap")
    for path, schema in ((queue, QUEUE), (inbox, INBOX)):
        with closing(sqlite3.connect(path)) as db, db:
            db.executescript(schema)


def tick(now):
    if type(now) is not int or not 0 <= now <= MAX_CLOCK:
        raise ValueError("choose a valid logical tick")


def advance_clock(db, now):
    last = db.execute("SELECT last_tick FROM logical_clock WHERE singleton=1").fetchone()[0]
    if now < last:
        raise ValueError("logical clock cannot move backward")
    db.execute("UPDATE logical_clock SET last_tick=? WHERE singleton=1", (now,))


def publish(queue, event_id, ticket, now):
    tick(now)
    if now > LAST_CLAIM:
        raise ValueError("not enough logical time for a new lease")
    for value in (event_id, ticket):
        if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", value):
            raise ValueError("invalid fixture event or ticket identity")
    payload = json.dumps({"type": "ticket.opened", "ticket": ticket}, separators=(",", ":"))
    with transaction(queue) as db:
        advance_clock(db, now)
        previous = db.execute("SELECT payload FROM delivery WHERE event_id=?", (event_id,)).fetchone()
        if previous:
            if previous["payload"] != payload:
                raise IdentityConflict("delivery ID already refers to different data")
            return False
        if db.execute("SELECT count(*) FROM delivery").fetchone()[0] >= MAX_ROWS:
            raise OverflowError("fixture storage limit reached")
        db.execute("INSERT INTO delivery(event_id,payload,state,due) VALUES(?,?,'ready',?)",
                   (event_id, payload, now))
    return True


def claim(queue, now):
    tick(now)
    with transaction(queue) as db:
        advance_clock(db, now)
        # A missing acknowledgement does not tell us whether an effect committed.
        db.execute("""UPDATE delivery SET state='dead', reason='lease-expired-outcome-unknown'
                      WHERE state='leased' AND lease_until<=? AND attempts>=?""",
                   (now, MAX_ATTEMPTS))
        if now > LAST_CLAIM:
            # End the bounded timeline without creating unobservable deadlines.
            db.execute("""UPDATE delivery SET state='dead', reason=
                          CASE state WHEN 'leased' THEN 'lease-expired-outcome-unknown'
                          ELSE 'fixture-time-exhausted' END
                          WHERE state='ready' OR (state='leased' AND lease_until<=?)""",
                       (now,))
            return None
        row = db.execute("""SELECT * FROM delivery WHERE attempts<?
                    AND ((state='ready' AND due<=?) OR (state='leased' AND lease_until<=?))
                    ORDER BY CASE state WHEN 'ready' THEN due ELSE lease_until END, event_id
                    LIMIT 1""", (MAX_ATTEMPTS, now, now)).fetchone()
        if not row:
            return None
        token = row["token"] + 1
        db.execute("""UPDATE delivery SET state='leased', lease_until=?, token=?,
                      attempts=attempts+1, reason=NULL WHERE event_id=?""",
                   (now + LEASE_TICKS, token, row["event_id"]))
        return row["event_id"], token, row["payload"]


def settle(queue, event_id, token, now, outcome):
    tick(now)
    if outcome not in ("ack", "transient", "permanent"):
        raise ValueError("unknown settlement")
    with transaction(queue) as db:
        advance_clock(db, now)
        row = db.execute("""SELECT attempts FROM delivery WHERE event_id=? AND token=?
                        AND state='leased' AND lease_until>?""", (event_id, token, now)).fetchone()
        if not row:
            return False
        attempts = row["attempts"]
        state, due, reason = "acked", now, None
        if outcome == "transient" and attempts < MAX_ATTEMPTS:
            retry_at = now + 2 ** (attempts - 1)
            if retry_at <= LAST_CLAIM:
                state, due, reason = "ready", retry_at, "transient"
            else:
                state, reason = "dead", "fixture-time-exhausted"
        elif outcome != "ack":
            state, reason = "dead", "retry-budget-exhausted" if outcome == "transient" else "permanent"
        db.execute("UPDATE delivery SET state=?,due=?,reason=? WHERE event_id=?",
                   (state, due, reason, event_id))
    return True


def apply_effect(inbox, event_id, payload):
    fingerprint = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    data = json.loads(payload)
    if data.get("type") != "ticket.opened":
        raise ValueError("unsupported event schema")
    with transaction(inbox) as db:
        existing = db.execute("SELECT fingerprint FROM receipt WHERE event_id=?", (event_id,)).fetchone()
        if existing:
            if existing["fingerprint"] != fingerprint:
                raise IdentityConflict("consumer saw different data for the same delivery ID")
            return False
        db.execute("INSERT INTO receipt VALUES(?,?)", (event_id, fingerprint))
        db.execute("""INSERT INTO projection VALUES(?,1)
                    ON CONFLICT(ticket) DO UPDATE SET notifications=notifications+1""",
                   (data["ticket"],))
    return True


def redrive(queue, event_id, now):
    """Lab-only operator decision after investigation; no automatic replay."""
    tick(now)
    if now > LAST_CLAIM:
        raise ValueError("not enough logical time for a new lease")
    with transaction(queue) as db:
        advance_clock(db, now)
        row = db.execute("SELECT state,redrives FROM delivery WHERE event_id=?", (event_id,)).fetchone()
        if not row or row["state"] != "dead" or row["redrives"] >= MAX_REDRIVES:
            return False
        generation = row["redrives"] + 1
        db.execute("INSERT INTO replay_audit VALUES(?,?,?)", (event_id, generation, now))
        db.execute("""UPDATE delivery SET state='ready',due=?,attempts=0,redrives=?,reason=NULL
                    WHERE event_id=?""", (now, generation, event_id))
    return True

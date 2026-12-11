"""Localhost REST lab: a committed acceptance is not completion."""
import hashlib
import http.client
import json
import socket
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing, contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

BACKOFF_MS = (100, 200)
MAX_BODY = 4096


def deliver(port, event_id, body, *, wait, budget_ms):
    """Fixed localhost route; retry only unknown outcomes or 503.

    Budget measures planned retry waits, not total elapsed time. Each HTTP
    operation also has an independent socket timeout.
    """
    remaining = budget_ms
    for delay in (*BACKOFF_MS, None):
        with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=1)) as conn:
            try:
                conn.request("POST", "/inbox", body, {"Event-ID": event_id})
                with conn.getresponse() as reply:
                    outcome = reply.status
            except (OSError, http.client.RemoteDisconnected):
                outcome = None
        if outcome not in (None, 503):
            return outcome
        if delay is None or delay > remaining:
            return "unconfirmed"
        remaining -= delay
        wait(delay)


def open_store(path):
    return closing(sqlite3.connect(path))


@contextmanager
def consumer(path, faults, seen):
    with open_store(path) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS inbox (
          id TEXT PRIMARY KEY, digest TEXT NOT NULL,
          state TEXT NOT NULL CHECK(state IN ('queued', 'processed'))
        )""")
    fault_script = iter(faults)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, status):
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_POST(self):
            if self.path != "/inbox":
                return self.reply(404)
            event_id = self.headers.get("Event-ID", "")
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return self.reply(400)
            if not event_id or not 0 < length <= MAX_BODY:
                return self.reply(400)
            self.connection.settimeout(1)
            body = self.rfile.read(length)
            try:
                event = json.loads(body)
            except (ValueError, UnicodeError):
                return self.reply(400)
            if len(body) != length or event != {"kind": "receipt.example"}:
                return self.reply(400)
            digest = hashlib.sha256(body).hexdigest()
            seen.append((event_id, digest))
            fault = next(fault_script, None)
            if fault == "busy":
                return self.reply(503)
            with open_store(path) as db, db:
                db.execute("""INSERT INTO inbox VALUES (?, ?, 'queued')
                              ON CONFLICT(id) DO NOTHING""", (event_id, digest))
                stored = db.execute("SELECT digest FROM inbox WHERE id = ?", (event_id,)).fetchone()
            if stored[0] != digest:
                return self.reply(409)
            if fault == "drop":
                self.connection.shutdown(socket.SHUT_WR)
                return
            return self.reply(202)

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join()


def process_one(path, event_id):
    """Model just one local transactional state change, not an external effect."""
    with open_store(path) as db, db:
        return db.execute("""UPDATE inbox SET state = 'processed'
                             WHERE id = ? AND state = 'queued'""", (event_id,)).rowcount


class WebhookReceiptTest(unittest.TestCase):
    BODY = b'{"kind":"receipt.example"}'
    EVENT = "example-1"

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = Path(directory.name) / "inbox.sqlite"
        self.seen = []
        self.delays = []

    def send(self, port, budget=300, body=None):
        return deliver(port, self.EVENT, self.BODY if body is None else body,
                       wait=self.delays.append, budget_ms=budget)

    def states(self):
        with open_store(self.store) as db:
            return db.execute("SELECT id, state FROM inbox ORDER BY id").fetchall()

    def test_busy_then_lost_reply_after_commit_then_ack_with_same_id(self):
        with consumer(self.store, ["busy", "drop"], self.seen) as port:
            self.assertEqual(self.send(port), 202)
        self.assertEqual(self.delays, [100, 200])
        self.assertEqual(self.seen, [(self.EVENT, hashlib.sha256(self.BODY).hexdigest())] * 3)
        self.assertEqual(self.states(), [(self.EVENT, "queued")])
        self.assertEqual(process_one(self.store, self.EVENT), 1)
        self.assertEqual(process_one(self.store, self.EVENT), 0)
        self.assertEqual(self.states(), [(self.EVENT, "processed")])

    def test_exhausted_wait_budget_can_leave_a_durable_receipt_and_reopen(self):
        with consumer(self.store, ["drop"], self.seen) as port:
            self.assertEqual(self.send(port, budget=99), "unconfirmed")
        self.assertEqual(self.delays, [])
        self.assertEqual(self.states(), [(self.EVENT, "queued")])
        with consumer(self.store, [], self.seen) as port:
            self.assertEqual(self.send(port), 202)
            self.assertEqual(self.send(port, body=b'{ "kind":"receipt.example" }'), 409)
        self.assertEqual(len(self.seen), 3, "409 must not be retried")
        self.assertEqual(self.states(), [(self.EVENT, "queued")])

    def test_persistent_busy_hits_attempt_limit_even_with_extra_wait_budget(self):
        with consumer(self.store, ["busy"] * 4, self.seen) as port:
            self.assertEqual(self.send(port, budget=1000), "unconfirmed")
        self.assertEqual(self.delays, [100, 200])
        self.assertEqual(len(self.seen), 3)
        self.assertEqual(self.states(), [])


if __name__ == "__main__":
    unittest.main()

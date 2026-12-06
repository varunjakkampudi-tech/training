"""Run a loopback-only form replay exercise against a temporary SQLite file."""

import http.client
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import parse_qs, urlencode

FORM_FIELDS = {"intent", "lesson", "category"}
LESSONS = {"forms", "navigation"}
CATEGORIES = {"example", "bug"}
KEY = re.compile(r"[a-z0-9-]{8,64}")
RECEIPT = re.compile(r"/thanks/([1-9][0-9]{0,17})")


def open_database(path):
    return sqlite3.connect(path, timeout=3, isolation_level=None)


def write_report(path, intent, lesson, category):
    with closing(open_database(path)) as db:
        # The write transaction serializes competing claims for the same intent.
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT id, lesson, category FROM reports WHERE intent = ?", (intent,)
        ).fetchone()
        if row and row[1:] != (lesson, category):
            db.rollback()
            return 409, None
        if row:
            receipt = row[0]
        else:
            receipt = db.execute(
                "INSERT INTO reports (intent, lesson, category) VALUES (?, ?, ?)",
                (intent, lesson, category),
            ).lastrowid
        db.commit()
        return 303, f"/thanks/{receipt}"


def request_handler(path, lose_reply_for):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, _format, *_args):
            pass

        def reply(self, status, message="", location=None):
            data = message.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            if location:
                self.send_header("Location", location)
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            if self.path != "/feedback":
                return self.reply(404)
            if self.headers.get_content_type() != "application/x-www-form-urlencoded":
                return self.reply(415)
            length = self.headers.get("Content-Length", "")
            if not length.isdecimal() or len(length) > 4 or not 0 < int(length) <= 1024:
                return self.reply(400)
            try:
                form = parse_qs(
                    self.rfile.read(int(length)).decode("ascii"),
                    keep_blank_values=True, strict_parsing=True, max_num_fields=3,
                    encoding="utf-8", errors="strict"
                )
            except (UnicodeError, ValueError):
                return self.reply(400)
            if set(form) != FORM_FIELDS or any(len(values) != 1 for values in form.values()):
                return self.reply(400)
            intent, lesson, category = (form[k][0] for k in ("intent", "lesson", "category"))
            if not KEY.fullmatch(intent) or lesson not in LESSONS or category not in CATEGORIES:
                return self.reply(422)
            status, location = write_report(path, intent, lesson, category)
            if intent == lose_reply_for and status == 303:
                # Deterministic lab-only fault: committed, but response never arrived.
                self.close_connection = True
                return
            return self.reply(status, location=location)

        def do_GET(self):
            match = RECEIPT.fullmatch(self.path)
            if not match:
                return self.reply(404)
            with closing(open_database(path)) as db:
                found = db.execute(
                    "SELECT 1 FROM reports WHERE id = ?", (int(match[1]),)
                ).fetchone()
            return self.reply(200, "Report received.") if found else self.reply(404)

    return Handler


@contextmanager
def serve(path, lose_reply_for=None):
    with closing(open_database(path)) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, "
            "intent TEXT UNIQUE NOT NULL, lesson TEXT NOT NULL, category TEXT NOT NULL)"
        )
    with ThreadingHTTPServer(("127.0.0.1", 0), request_handler(path, lose_reply_for)) as server:
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05})
        worker.start()
        try:
            yield server.server_address[1]
        finally:
            server.shutdown()
            worker.join()


def request(port, method, route, form=None):
    payload = urlencode(form) if form is not None else None
    headers = {"Content-Type": "application/x-www-form-urlencoded"} if form is not None else {}
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=4)) as client:
        client.request(method, route, payload, headers)
        with client.getresponse() as response:
            return response.status, response.getheader("Location"), response.read()


def post(port, intent, lesson="forms", category="example"):
    return request(port, "POST", "/feedback", {"intent": intent, "lesson": lesson, "category": category})


def report_count(path):
    with closing(open_database(path)) as db:
        return db.execute("SELECT COUNT(*) FROM reports").fetchone()[0]


def main():
    with TemporaryDirectory(prefix="training-form-replay-") as temp:
        path = Path(temp) / "reports.sqlite3"
        with serve(path, lose_reply_for="lost-response") as port:
            try:
                post(port, "lost-response")
            except http.client.RemoteDisconnected:
                pass
            else:
                raise AssertionError("the first POST reply should be lost")
            assert report_count(path) == 1, "lost response occurs after commit"

        with serve(path) as port:
            status, receipt, _ = post(port, "lost-response")
            assert status == 303 and receipt == "/thanks/1"
            assert request(port, "GET", receipt)[0] == 200
            assert request(port, "GET", receipt)[0] == 200
            assert post(port, "lost-response", category="bug")[0] == 409
            assert report_count(path) == 1

            assert post(port, "corrected-form", lesson="unknown")[0] == 422
            assert report_count(path) == 1
            assert post(port, "corrected-form")[0] == 303
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _: post(port, "two-clicks"), range(2)))
            assert all(result[0] == 303 for result in results)
            assert results[0][1] == results[1][1] == "/thanks/3"
            assert report_count(path) == 3

    print("PASS: commit before lost reply, listener restart, same receipt, "
          "409 on changed intent, invalid submission does not consume key, "
          "and parallel duplicate writes produce one report.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so the lab assertions are checked.")
    main()

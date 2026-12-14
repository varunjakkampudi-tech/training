"""Loopback GET exercise; not a general-purpose HTTP validator parser."""
from datetime import datetime, timezone
from email.utils import format_datetime, parsedate_to_datetime
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
import unittest


MODIFIED = datetime(2024, 1, 1, tzinfo=timezone.utc)
TAG = '"v2"'
BODY = b'{"revision":2}'


class RepresentationHandler(BaseHTTPRequestHandler):
    def log_message(self, _format, *args):
        pass

    def do_GET(self):
        if self.path != "/catalog":
            self.send_error(404)
            return

        tag = self.headers.get("If-None-Match")
        date = self.headers.get("If-Modified-Since")
        if tag is not None:
            # Fixture inputs are one well-formed tag, optionally weak.
            unchanged = tag.removeprefix("W/") == TAG
        else:
            unchanged = False
            if date is not None:
                try:
                    parsed = parsedate_to_datetime(date)
                    # This exercise recognizes only canonical IMF-fixdate.
                    unchanged = (
                        parsed.utcoffset() == timezone.utc.utcoffset(None)
                        and date == format_datetime(parsed, usegmt=True)
                        and MODIFIED <= parsed
                    )
                except ValueError:
                    pass

        self.send_response(304 if unchanged else 200)
        self.send_header("ETag", TAG)
        self.send_header("Last-Modified", format_datetime(MODIFIED, usegmt=True))
        self.send_header("Cache-Control", "private, no-cache")
        if not unchanged:
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(BODY)))
        self.end_headers()
        if not unchanged:
            self.wfile.write(BODY)


class ValidatorPrecedenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), RepresentationHandler)
        cls.addClassCleanup(cls.server.server_close)
        thread = Thread(target=cls.server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(cls.server.shutdown)

    def get(self, headers=None, path="/catalog"):
        connection = HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            connection.request("GET", path, headers=headers or {})
            response = connection.getresponse()
            return response.status, response.getheader("ETag"), response.read()
        finally:
            connection.close()

    def test_timestamp_can_validate_when_no_tag_is_supplied(self):
        date = format_datetime(MODIFIED, usegmt=True)
        self.assertEqual(self.get(), (200, TAG, BODY))
        self.assertEqual(self.get({"If-Modified-Since": date}), (304, TAG, b""))
        self.assertEqual(self.get({"If-Modified-Since": "invalid"}), (200, TAG, BODY))

    def test_changed_tag_wins_even_when_timestamp_matches(self):
        # The old cached representation was written in the same HTTP-date second.
        headers = {"If-None-Match": '"v1"', "If-Modified-Since": format_datetime(MODIFIED, usegmt=True)}
        self.assertEqual(self.get(headers), (200, TAG, BODY))

    def test_matching_weak_tag_wins_even_when_timestamp_is_older(self):
        headers = {"If-None-Match": 'W/"v2"', "If-Modified-Since": "Sun, 31 Dec 2023 23:59:59 GMT"}
        self.assertEqual(self.get(headers), (304, TAG, b""))

    def test_missing_resource_does_not_turn_into_304(self):
        self.assertEqual(self.get({"If-None-Match": TAG}, path="/missing")[0], 404)

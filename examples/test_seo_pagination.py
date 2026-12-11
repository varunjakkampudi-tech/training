"""Bounded source-HTML pagination check over loopback HTTP, not a crawler."""
from contextlib import contextmanager
from html import escape
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import runpy
from threading import Thread
import unittest
from urllib.parse import urljoin, urlsplit

# Reuse the migration workshop's bounded, single-hop HTTP client and parser.
signals = runpy.run_path(str(Path(__file__).with_name("seo-migration-lab.py")))
ITEMS = {"/boots": "Rain boot", "/boots?page=2": "Trail boot"}


@contextmanager
def shop(fault=None):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            path = self.path
            if path not in ITEMS:  # Out-of-range pages are not empty 200s.
                self.send_error(404)
                return
            canonical_path = "/boots" if fault == "fold" else path
            next_page = {
                "fragment": '<a href="#page-2">Next page</a>',
                "button": '<button type="button">Load more</button>',
            }.get(fault, '<a href="/boots?page=2">Next page</a>')
            next_page = next_page if path == "/boots" else ""
            canonical = escape(origin + canonical_path, quote=True)
            body = (f'<!doctype html><html lang="en"><head><title>Boots</title>'
                    f'<link rel="canonical" href="{canonical}"></head><body>'
                    f'<main><h1>Boots</h1><p>{ITEMS[path]}</p>{next_page}</main>'
                    f'</body></html>').encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        port = server.server_port
        origin = f"http://127.0.0.1:{port}"
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        worker.start()
        try:
            yield port, origin
        finally:
            server.shutdown()
            worker.join()


def audit(port, origin):
    issues = []
    for path, product in ITEMS.items():
        status, _, body = signals["fetch"](port, path)
        page = signals["Signals"](body)
        if status != 200 or product not in body:
            issues.append(f"standalone content: {path}")
        if page.canonical != [origin + path]:
            issues.append(f"self-canonical: {path}")
        if path == "/boots":
            page_two = origin + "/boots?page=2"
            links = [urlsplit(urljoin(origin + path, link)) for link in page.links if link]
            if not any(not link.fragment and link.geturl() == page_two for link in links):
                issues.append("page two needs a real, fragment-free source link")
    if signals["fetch"](port, "/boots?page=3")[0] != 404:
        issues.append("out-of-range page should be 404")
    return issues


class PaginationTest(unittest.TestCase):
    def test_distinct_pages_have_standalone_content_and_matching_canonicals(self):
        with shop() as (port, origin):
            self.assertEqual(audit(port, origin), [])

    def test_page_two_must_not_canonicalize_to_page_one(self):
        with shop("fold") as (port, origin):
            self.assertEqual(audit(port, origin), ["self-canonical: /boots?page=2"])

    def test_action_only_and_fragment_only_controls_do_not_expose_second_url(self):
        for fault in ("fragment", "button"):
            with self.subTest(fault=fault), shop(fault) as (port, origin):
                self.assertEqual(audit(port, origin),
                                 ["page two needs a real, fragment-free source link"])


if __name__ == "__main__":
    unittest.main()

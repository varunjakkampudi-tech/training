"""Measure startup readiness on loopback; not an ALB implementation."""

import json
from contextlib import contextmanager
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread


@contextmanager
def target(ready):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/live":
                status = 200
            elif self.path == "/ready":
                status = 200 if ready.is_set() else 503
            else:
                status = 404
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05})
        worker.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            worker.join()


def probe(port, path):
    connection = HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        response.read()
        return response.status
    finally:
        connection.close()


def run():
    ready = Event()
    with target(ready) as port:
        report = {
            "before_live": probe(port, "/live"),
            "before_ready": probe(port, "/ready"),
            "wrong_path_before": probe(port, "/readyz"),
        }
        ready.set()
        report["after_ready"] = probe(port, "/ready")
        report["wrong_path_after"] = probe(port, "/readyz")
        return report


if __name__ == "__main__":
    print(json.dumps(run(), indent=2))

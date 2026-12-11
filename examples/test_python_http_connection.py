"""HTTP/1.1 reuse and retirement against a fresh standard-library loopback server."""

from contextlib import closing, contextmanager
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
import unittest


class TrackingServer(HTTPServer):
    def __init__(self):
        self.accepted = 0
        self.requests = []
        super().__init__(("127.0.0.1", 0), Handler)

    def get_request(self):
        sock, peer = super().get_request()
        sock.settimeout(3)
        self.accepted += 1
        return sock, peer


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        connection_id = self.server.accepted
        self.server.requests.append((self.path, connection_id))
        payload = self.path.encode("ascii")
        self.send_response(200)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Lab-Connection", str(connection_id))
        if self.path == "/retire":
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format, *args):
        pass


@contextmanager
def loopback():
    with TrackingServer() as server:
        runner = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05})
        runner.start()
        try:
            with closing(HTTPConnection("127.0.0.1", server.server_port, timeout=3)) as client:
                yield server, client
        finally:
            server.shutdown()
            runner.join()


def read_reply(client, route):
    client.request("GET", route)
    with client.getresponse() as reply:
        return reply.status, reply.getheader("X-Lab-Connection"), reply.read()


class ConnectionLifecycleTests(unittest.TestCase):
    def test_fully_read_replies_reuse_socket_until_server_retires_it(self):
        with loopback() as (server, client):
            self.assertEqual(read_reply(client, "/first"), (200, "1", b"/first"))
            self.assertEqual(read_reply(client, "/retire"), (200, "1", b"/retire"))
            self.assertEqual(read_reply(client, "/after"), (200, "2", b"/after"))
        self.assertEqual(server.accepted, 2)
        self.assertEqual(server.requests, [("/first", 1), ("/retire", 1), ("/after", 2)])

    def test_abandoned_body_is_followed_by_explicit_socket_retirement(self):
        with loopback() as (server, client):
            client.request("GET", "/first")
            with client.getresponse() as reply:
                self.assertEqual(reply.getheader("X-Lab-Connection"), "1")
                self.assertEqual(reply.read(1), b"/")
            client.close()
            self.assertEqual(read_reply(client, "/after"), (200, "2", b"/after"))
        self.assertEqual(server.accepted, 2)
        self.assertEqual(server.requests, [("/first", 1), ("/after", 2)])


if __name__ == "__main__":
    unittest.main(verbosity=2)

"""Local, bounded SEO migration contract. Standard library only."""
from contextlib import contextmanager
from html import escape
from html.parser import HTMLParser
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from urllib.parse import urlsplit
from xml.etree import ElementTree as XML

MOVES = {"/old/boots": "/shop/trail-boots", "/old/daypack": "/shop/daypack"}
RETIRED = "/old/discontinued"
DUPLICATE = "/shop/trail-boots?utm_source=training"
CANONICALS = tuple(MOVES.values())
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
FAULTS = ("chain", "loop", "external", "canonical", "robots", "noindex", "sitemap", "duplicate", "links", "retired")
BODY_LIMIT = 16_384


@contextmanager
def migration_site(fault=None):
    if fault is not None and fault not in FAULTS:
        raise ValueError("unknown fixture fault")

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, status, body="", kind="text/html", **headers):
            data = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", kind + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            for key, value in headers.items():
                self.send_header(key.replace("_", "-"), value)
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            url = urlsplit(self.path)
            path = url.path
            if path in MOVES:
                if url.query not in ("", "utm_source=sample"):
                    return self.reply(404)
                destination = MOVES[path]
                if path == "/old/boots":
                    destination = {
                        "chain": "/intermediate/boots",
                        "loop": "/old/boots",
                        "external": "https://example.invalid/shop/trail-boots",
                    }.get(fault, destination)
                return self.reply(301, Location=destination)
            if path == "/intermediate/boots" and fault == "chain":
                return self.reply(301, Location=MOVES["/old/boots"])
            if path == RETIRED:
                return self.reply(301, Location="/") if fault == "retired" else self.reply(410)
            if path == "/":
                links = list(CANONICALS)
                if fault == "links":
                    links[0] = "/old/boots"
                body = "".join(f'<li><a href="{p}">{p.rsplit("/",1)[-1]}</a></li>' for p in links)
                return self.reply(200, f"<title>Training shop</title><main><ul>{body}</ul></main>")
            if path == "/robots.txt":
                disallow = "/shop/" if fault == "robots" else ""
                return self.reply(200, f"User-agent: *\nDisallow: {disallow}\nSitemap: {origin}/sitemap.xml\n",
                                  kind="text/plain")
            if path == "/sitemap.xml":
                extra = {"sitemap": ("/old/boots",), "duplicate": (CANONICALS[0],)}.get(fault, ())
                urls = (*CANONICALS, *extra)
                entries = "".join(f"<url><loc>{escape(origin + p)}</loc></url>" for p in urls)
                return self.reply(200, f'<urlset xmlns="{SITEMAP_NS}">{entries}</urlset>',
                                  kind="application/xml")
            if path in CANONICALS and self.path in (*CANONICALS, DUPLICATE):
                target = "/old/boots" if fault == "canonical" and path == CANONICALS[0] else path
                robots = '<meta name="robots" content="noindex">' if fault == "noindex" else ""
                return self.reply(200, f'<html lang="en"><head><title>Training product</title>{robots}'
                                  f'<link rel="canonical" href="{origin}{target}"></head>'
                                  f'<body><main><h1>{path.rsplit("/",1)[-1]}</h1></main></body></html>')
            return self.reply(404)

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        port = server.server_port
        origin = f"http://127.0.0.1:{port}"
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield port
        finally:
            server.shutdown()
            thread.join()


class Signals(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.canonical = []
        self.robots = []
        self.links = []
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "link" and "canonical" in (values.get("rel") or "").lower().split():
            self.canonical.append(values.get("href"))
        if tag == "meta" and (values.get("name") or "").lower() == "robots":
            self.robots.extend((values.get("content") or "").lower().replace(",", " ").split())
        if tag == "a":
            self.links.append(values.get("href"))


def fetch(port, path):
    """One hop, no redirect following; only the fixture loopback origin is contacted."""
    if not path.startswith("/") or path.startswith("//") or any(c in path for c in "\r\n"):
        raise ValueError("expected an origin-relative fixture path")
    connection = HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        body = response.read(BODY_LIMIT + 1)
        if len(body) > BODY_LIMIT:
            raise ValueError("fixture response exceeds body budget")
        return response.status, dict(response.getheaders()), body.decode("utf-8")
    finally:
        connection.close()


def audit(port):
    origin = f"http://127.0.0.1:{port}"
    errors = []
    for old, expected in MOVES.items():
        status, headers, _ = fetch(port, old)
        if status not in {301, 308} or headers.get("Location") != expected:
            errors.append(f"redirect {old}: expected one permanent hop to {expected}")
    if fetch(port, RETIRED)[0] != 410:
        errors.append("retired URL must return 410, not a blanket redirect")

    for path in (*CANONICALS, DUPLICATE):
        status, headers, body = fetch(port, path)
        signal = Signals(body)
        expected = origin + urlsplit(path).path
        if status != 200 or signal.canonical != [expected]:
            errors.append(f"canonical {path}: expected one final 200 page pointing at {expected}")
        x_robots = headers.get("X-Robots-Tag", "").lower().replace(",", " ").split()
        if {"noindex", "none"}.intersection((*signal.robots, *x_robots)):
            errors.append(f"index directive {path}: canonical candidate must not send noindex")

    status, _, body = fetch(port, "/")
    if status != 200 or Signals(body).links != list(CANONICALS):
        errors.append("internal links must point directly to canonical pages")

    status, _, body = fetch(port, "/robots.txt")
    expected_robots = ["User-agent: *", "Disallow:", f"Sitemap: {origin}/sitemap.xml"]
    if status != 200 or [line.strip() for line in body.splitlines()] != expected_robots:
        errors.append("robots fixture must allow crawling and advertise the canonical sitemap")

    status, _, body = fetch(port, "/sitemap.xml")
    try:
        root = XML.fromstring(body)
        # In this bounded fixture, each URL entry has exactly one loc and no other fields.
        prefix = "{" + SITEMAP_NS + "}"
        if root.tag != prefix+"urlset" or any(
            entry.tag != prefix+"url" or
            [child.tag for child in entry] != [prefix+"loc"]
            for entry in root
        ):
            raise ValueError("unexpected fixture sitemap shape")
        locations = [entry[0].text for entry in root]
        expected_locations = {origin + path for path in CANONICALS}
        if status != 200 or len(locations) != len(set(locations)) or set(locations) != expected_locations:
            raise ValueError("wrong URL set or status")
    except (XML.ParseError, ValueError):
        errors.append("sitemap must include each final canonical once and only once")
    return errors


if __name__ == "__main__":
    with migration_site() as port:
        failures = audit(port)
        if failures:
            raise SystemExit("\n".join(failures))
        print("PASS: 2 one-hop migrations, 1 retired URL, canonical + duplicate pages, internal links, robots, sitemap.")

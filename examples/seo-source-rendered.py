"""Compare HTTP source and a real Chrome-rendered DOM on a local-only fixture."""
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import threading
from urllib.request import ProxyHandler, build_opener

PUBLIC = "/products/copper-bottle"
PREVIEW = "/preview/copper-bottle"


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


class HeadSignals(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.in_head = False
        self.canonicals = []
        self.robots = set()
        self.descriptions = []
        self.enhanced = False
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "head":
            self.in_head = True
        if tag == "body":
            self.enhanced = attrs.get("data-enhanced") == "true"
        if not self.in_head:
            return
        if tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if tag == "meta":
            if attrs.get("name", "").lower() == "robots":
                self.robots.update(word.strip().lower() for word in attrs.get("content", "").split(","))
            if attrs.get("name", "").lower() == "description":
                self.descriptions.append(attrs.get("content"))

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        origin = f"http://127.0.0.1:{self.server.server_port}"
        public = origin + PUBLIC
        if self.path == "/robots.txt":
            self.reply(200, "text/plain", f"User-agent: *\nAllow: /\nSitemap: {origin}/sitemap.xml\n")
        elif self.path == "/sitemap.xml":
            self.reply(200, "application/xml", '<?xml version="1.0"?>'
                       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                       f"<url><loc>{public}</loc></url></urlset>")
        elif self.path in (PUBLIC, PREVIEW):
            preview = self.path == PREVIEW
            canonical = public if not preview else origin + PREVIEW
            robots = '<meta name="robots" content="noindex">' if preview else ""
            # This collision is intentional: browser rendering masks a source noindex.
            mutation = """document.querySelector('meta[name=robots]').remove();
              document.querySelector('link[rel=canonical]').href=location.origin+'/products/copper-bottle';
              document.querySelector('meta[name=description]').content='Changed by JavaScript';""" if preview else ""
            description = "Editorial preview" if preview else "Synthetic copper bottle catalog item"
            self.reply(200, "text/html", f'''<!doctype html><html lang="en"><head>
              <meta charset="utf-8"><title>Copper bottle fixture</title>
              <link rel="canonical" href="{canonical}">{robots}
              <meta name="description" content="{description}">
              </head><body><h1>Copper bottle</h1><script>
              {mutation}
              document.body.dataset.enhanced='true';
              </script></body></html>''')
        else:
            self.reply(404, "text/plain", "Not found")

    def reply(self, status, content_type, text):
        body = text.encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


def rendered(chrome, origin, route, profile):
    args = [str(chrome), "--headless=new", "--no-first-run", "--no-default-browser-check",
            "--disable-background-networking", "--no-proxy-server", "--dump-dom", "--timeout=5000",
            "--user-data-dir=" + str(profile), origin + route]
    run = subprocess.run(args, capture_output=True, encoding="utf-8", errors="replace", timeout=25)
    verify(run.returncode == 0, f"Chrome failed: {run.stderr[-500:]}")
    return HeadSignals(run.stdout)


def main():
    chrome = os.environ.get("TRAINING_CHROME") or (
        "C:/Program Files/Google/Chrome/Application/chrome.exe" if os.name == "nt" else "chromium")
    base = Path(tempfile.gettempdir()).resolve(strict=True)
    profile = Path(tempfile.mkdtemp(prefix="training-seo-chrome-", dir=base))
    identity = profile.lstat()
    direct = build_opener(ProxyHandler({}))
    try:
        with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
            origin = f"http://127.0.0.1:{server.server_port}"
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                def get(route):
                    with direct.open(origin + route, timeout=5) as res:
                        verify(res.status == 200, f"Route {route} is not 200")
                        return res.read().decode()

                for route in (PUBLIC, PREVIEW):
                    src, dom = HeadSignals(get(route)), rendered(chrome, origin, route, profile)
                    verify(not src.enhanced and dom.enhanced, "Did not observe browser script execution")
                    verify(len(src.canonicals) == len(dom.canonicals) == 1, "Expected one canonical per head")
                    verify(len(src.descriptions) == len(dom.descriptions) == 1, "Expected a single description")
                    if route == PUBLIC:
                        verify(src.canonicals == dom.canonicals == [origin + PUBLIC]
                               and src.descriptions == dom.descriptions and not (src.robots or dom.robots),
                               "Public product head must be consistent")
                        print("Public route: source and rendered head agree; no fixture noindex signal")
                    else:
                        verify(src.canonicals == [origin + PREVIEW] and dom.canonicals == [origin + PUBLIC]
                               and src.descriptions != dom.descriptions and src.robots == {"noindex"}
                               and not dom.robots, "Expected intentional canonical/description/noindex drift")
                        print("Preview: source noindex was removed in Chrome, and canonical/description drift detected")

                verify("Allow: /" in get("/robots.txt"), "Fixture crawling declaration changed")
                sitemap = get("/sitemap.xml")
                verify(f"<loc>{origin + PUBLIC}</loc>" in sitemap and PREVIEW not in sitemap,
                       "Expected only public product discovery in sitemap")
                print("Sitemap lists public URL only; robots allow does not authorize indexing")
            finally:
                server.shutdown()
                worker.join(timeout=5)
                verify(not worker.is_alive(), "Fixture HTTP server did not stop")
    finally:
        current = profile.lstat()
        verify(profile.parent == base and profile.resolve(strict=True) == profile
               and profile.name.startswith("training-seo-chrome-")
               and not profile.is_symlink() and not getattr(profile, "is_junction", lambda: False)()
               and profile.is_dir() and (current.st_dev, current.st_ino) == (identity.st_dev, identity.st_ino),
               "Refusing cleanup for an unexpected profile directory")
        shutil.rmtree(profile)
        verify(not profile.exists(), "Fixture Chrome profile was not removed")
    print("PASS: loopback-only fixture and isolated profile cleaned up; no crawler or index observation")


if __name__ == "__main__":
    main()

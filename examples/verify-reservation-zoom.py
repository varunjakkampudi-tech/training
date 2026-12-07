"""Verify actual 400% Chrome page zoom on the synthetic reservation fixture."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


HTML = Path(__file__).with_name("reservation-filter.html").read_bytes()


class Reservation(BaseHTTPRequestHandler):
    def do_GET(self):
        route = urlsplit(self.path)
        if route.path != "/reservation-filter.html":
            self.send_error(404)
            return
        html = HTML
        if route.query == "control=overflow":
            html = HTML.replace(b"</style>", b"main{min-inline-size:480px}</style>", 1)
            assert html != HTML
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)

    def log_message(self, *_args):
        pass


def dimensions(page):
    return page.evaluate("""() => ({
        inner: innerWidth,
        outer: outerWidth,
        dpr: devicePixelRatio,
        pinch: visualViewport.scale,
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth
    })""")


def verify_reflow(page):
    measured = dimensions(page)
    assert measured["scroll"] <= measured["client"], f"Horizontal overflow: {measured}"
    return measured


def focus_is_visible(locator):
    expect(locator).to_be_focused()
    assert locator.evaluate("""element => {
      const rect = element.getBoundingClientRect();
      const root = document.documentElement;
      const left = Math.max(0, rect.left);
      const right = Math.min(root.clientWidth, rect.right);
      const top = Math.max(0, rect.top);
      const bottom = Math.min(root.clientHeight, rect.bottom);
      const visible = left < right && top < bottom && rect.left >= 0 && rect.right <= root.clientWidth + 1;
      return visible && element.contains(document.elementFromPoint((left+right)/2, (top+bottom)/2));
    }"""), "Focused target is clipped or covered."


def verify_workflow(page):
    page.keyboard.press("Tab")
    focus_is_visible(page.locator("#back"))
    page.keyboard.press("Tab")
    focus_is_visible(page.locator("#date"))

    seen = set()
    for _ in range(16):
        page.keyboard.press("Tab")
        identifier = page.evaluate("document.activeElement.id")
        seen.add(identifier)
        if identifier == "apply":
            break
    assert {"party", "apply"} <= seen, seen
    focus_is_visible(page.get_by_role("button", name="Apply filters"))
    page.keyboard.press("Enter")
    focus_is_visible(page.locator("#summary-heading"))
    expect(page.get_by_role("alert")).to_have_text("Two filters need attention.")
    verify_reflow(page)

    page.keyboard.press("Tab")
    expect(page.locator("a[href='#date']")).to_be_focused()
    page.keyboard.press("Enter")
    focus_is_visible(page.locator("#date"))

    # The focus/error path above is keyboard-only. Seed the native locale-dependent date for the fix.
    page.locator("#date").fill("2030-04-09")
    page.locator("#party").fill("4")
    expect(page.locator("#summary")).to_be_hidden()
    verify_reflow(page)
    page.keyboard.press("Tab")
    focus_is_visible(page.get_by_role("button", name="Apply filters"))
    with page.expect_navigation(wait_until="load"):
        page.keyboard.press("Enter")
    assert page.url.endswith("?date=2030-04-09&party=4"), page.url
    verify_reflow(page)

    page.goto(page.url.split("?")[0])
    opener = page.get_by_role("button", name="Open filter help")
    page.locator("#apply").focus()
    page.keyboard.press("Tab")
    focus_is_visible(opener)
    page.keyboard.press("Enter")
    modal = page.get_by_role("dialog")
    expect(modal).to_be_visible()
    focus_is_visible(modal.get_by_role("button", name="Close help"))
    assert modal.evaluate("element => element.scrollWidth <= element.clientWidth")
    verify_reflow(page)
    page.keyboard.press("Escape")
    expect(modal).to_be_hidden()
    focus_is_visible(opener)


def browser_check(origin):
    with TemporaryDirectory(prefix="training-reservation-zoom-") as profile, sync_playwright() as pw:
        # The separate headless shell has no chrome://settings WebUI.
        options = {"channel": "chromium"}
        if binary := os.environ.get("TRAINING_CHROMIUM"):
            options = {"executable_path": binary}
        context = pw.chromium.launch_persistent_context(
            profile, headless=True, no_viewport=True, chromium_sandbox=True,
            args=["--window-size=1280,900", "--force-device-scale-factor=1"], **options,
        )
        try:
            page = context.pages[0]
            page.goto(origin)
            baseline = dimensions(page)
            if baseline["inner"] != 1280:
                # Native window bounds include platform borders; calibrate the content width.
                session = context.new_cdp_session(page)
                window = session.send("Browser.getWindowForTarget")
                width = window["bounds"]["width"] + 1280 - baseline["inner"]
                session.send("Browser.setWindowBounds",
                             {"windowId": window["windowId"], "bounds": {"width": width}})
                page.wait_for_function("innerWidth === 1280")
                session.detach()
                baseline = dimensions(page)
            assert baseline["inner"] == 1280 and baseline["dpr"] == 1, baseline
            settings = context.new_page()
            settings.goto("chrome://settings/appearance")
            zoom = settings.locator("select#zoomLevel")
            expect(zoom).to_have_value("1")
            zoom.select_option("4")
            expect(zoom).to_have_value("4")
            page.reload()
            measured = verify_reflow(page)
            assert measured["outer"] == baseline["outer"] and measured["inner"] == 320, measured
            assert measured["dpr"] == 4 * baseline["dpr"] and measured["pinch"] == 1, measured
            verify_workflow(page)

            page.goto(origin + "?control=overflow")
            negative = dimensions(page)
            assert negative["inner"] == measured["inner"] and negative["dpr"] == measured["dpr"]
            try:
                verify_reflow(page)
            except AssertionError as error:
                assert str(error).startswith("Horizontal overflow:"), error
            else:
                raise AssertionError("The deliberate fixed-width negative control should fail.")
            print(f"PASS: Chrome page zoom 100% to 400%; CSS viewport {baseline['inner']} to {measured['inner']}; "
                  f"DPR {baseline['dpr']} to {measured['dpr']}; no pinch zoom; "
                  f"client/scroll {measured['client']}/{measured['scroll']} vs failing control "
                  f"{negative['client']}/{negative['scroll']}.")
            print("Keyboard error, correction/submit, visible focus and modal dismissal/return passed.")
        finally:
            context.close()


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Reservation) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser_check(f"http://127.0.0.1:{server.server_port}/reservation-filter.html")
        finally:
            server.shutdown()

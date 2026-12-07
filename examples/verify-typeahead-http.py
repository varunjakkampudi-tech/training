"""Run only against the isolated, synthetic warehouse search fixture."""
import os
from pathlib import Path
from queue import Queue
from subprocess import PIPE, Popen, TimeoutExpired
from threading import Thread

from playwright.sync_api import expect, sync_playwright

base = Path(__file__).resolve().parent
server = Popen(["node", "typeahead-http.mjs"], cwd=base, stdout=PIPE, text=True)
lines = Queue()
Thread(target=lambda: lines.put(server.stdout.readline().strip()), daemon=True).start()

try:
    origin = lines.get(timeout=15)
    assert origin.startswith("http://127.0.0.1:") and origin.endswith("/")
    with sync_playwright() as playwright:
        options = {}
        if binary := os.environ.get("TRAINING_CHROMIUM"):
            options["executable_path"] = binary
        browser = playwright.chromium.launch(**options)
        page = browser.new_page(viewport={"width": 320, "height": 780})
        page.goto(origin)
        box = page.get_by_role("combobox", name="Warehouse name")
        status = page.get_by_role("status")
        first = origin + "api/search?q=a"
        second = origin + "api/search?q=al"
        with page.expect_request(lambda request: request.url == first):
            box.fill("a")
        with page.expect_event("requestfailed", predicate=lambda request: request.url == first) as aborted:
            with page.expect_response(lambda response: response.url == second) as match:
                box.fill("al")
        assert "ABORTED" in aborted.value.failure.upper(), aborted.value.failure
        assert match.value.status == 200

        expect(page.get_by_role("option")).to_have_text(["Alpha", "Alpine"])
        expect(box).to_have_attribute("aria-expanded", "true")
        box.press("ArrowDown")
        expect(box).to_have_attribute("aria-activedescendant", "warehouse-option-0")
        box.press("ArrowDown")
        expect(page.get_by_role("option", name="Alpine")).to_have_attribute("aria-selected", "true")
        expect(box).to_be_focused()
        box.press("ArrowUp")
        expect(box).to_have_attribute("aria-activedescendant", "warehouse-option-0")
        box.press("Enter")
        expect(box).to_have_value("Alpha")
        expect(box).to_have_attribute("aria-expanded", "false")
        expect(status).to_have_text("Alpha selected.")

        box.fill("al")
        expect(page.get_by_role("option")).to_have_count(2)
        box.press("ArrowDown")
        expect(box).to_have_attribute("aria-activedescendant", "warehouse-option-0")
        box.press("Escape")
        expect(box).to_have_value("al")
        expect(box).to_have_attribute("aria-expanded", "false")
        assert box.get_attribute("aria-activedescendant") is None

        box.fill("offline")
        expect(status).to_contain_text("unavailable")
        box.fill("zzz")
        expect(status).to_have_text("No matches.")
        box.fill("al")
        expect(page.get_by_role("option")).to_have_count(2)
        box.press("Tab")
        expect(page.get_by_role("button", name="Next step")).to_be_focused()
        expect(box).to_have_attribute("aria-expanded", "false")
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        print(f"Chromium {browser.version}: real request abort, newest results, 503 and empty states, keyboard and 320px passed.")
        browser.close()
finally:
    server.terminate()
    try:
        server.wait(timeout=5)
    except TimeoutExpired:
        server.kill()
        server.wait(timeout=5)
    server.stdout.close()

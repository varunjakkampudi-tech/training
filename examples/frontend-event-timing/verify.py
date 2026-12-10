"""Exercise trusted browser input in an isolated on-disk Chromium fixture."""
from pathlib import Path
import os
from statistics import median

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent


def run(browser):
    page = browser.new_page(viewport={"width": 390, "height": 720})
    page.route("**/*", lambda route: route.abort() if route.request.url.startswith(("http:", "https:")) else route.continue_())
    try:
        page.goto((HERE / "index.html").as_uri())
        assert page.evaluate("readLab().supported"), "This browser does not expose Event Timing."
        for number, mode in enumerate(("blocking", "split", "split", "blocking", "blocking", "split"), 1):
            page.locator("#" + mode).click()
            page.wait_for_function("(n) => readLab().entries.length === n && readLab().completions.length === n", arg=number)
            evidence = page.evaluate("readLab()")
            event, complete = evidence["entries"][-1], evidence["completions"][-1]
            assert event["target"] == complete["mode"] == mode
            assert event["id"] > 0 and event["inputDelay"] >= 0
            assert event["duration"] >= 16 and event["duration"] % 8 == 0
            assert complete["completed"] == 8 and complete["elapsed"] >= 8 * 24
        assert len({item["id"] for item in evidence["entries"]}) == 6
        by_mode = {
            mode: [event for event in evidence["entries"] if event["target"] == mode]
            for mode in ("blocking", "split")
        }
        block = median(item["processing"] for item in by_mode["blocking"])
        split = median(item["processing"] for item in by_mode["split"])
        assert block - split >= 100, (block, split)
        for mode, events in by_mode.items():
            durations = median(item["duration"] for item in events)
            processing = median(item["processing"] for item in events)
            elapsed = median(item["elapsed"] for item in evidence["completions"] if item["mode"] == mode)
            print(f"{mode}: click duration {durations:.0f} ms; processing {processing:.1f} ms; work completion {elapsed:.1f} ms")
    finally:
        page.close()


with sync_playwright() as playwright:
    with playwright.chromium.launch(executable_path=os.environ.get("TRAINING_CHROME")) as browser:
        print(f"Chromium {browser.version}")
        run(browser)

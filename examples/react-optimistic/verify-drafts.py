"""Browser smoke for the synthetic React draft lab; use a disposable context."""
from contextlib import contextmanager
import os
from pathlib import Path
from queue import Empty, Queue
from subprocess import PIPE, Popen, TimeoutExpired
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent


def serve():
    process = Popen(["node", "serve.mjs"], cwd=HERE, stdout=PIPE, text=True)
    lines = Queue()
    Thread(target=lambda: lines.put(process.stdout.readline().strip()), daemon=True).start()
    try:
        origin = lines.get(timeout=15)
        if not origin.startswith("http://127.0.0.1:") or not origin.endswith("/"):
            raise RuntimeError("The React fixture did not report a loopback URL.")
        return process, origin
    except (Empty, RuntimeError):
        stop(process)
        raise


def stop(process):
    try:
        process.terminate()
        process.wait(timeout=5)
    except TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    finally:
        process.stdout.close()


def verify_versioned_save(browser, origin):
    first, second = browser.new_page(), browser.new_page()
    endpoint = origin + "api/versioned-note"
    for page in (first, second):
        page.goto(origin + "conflict")
        expect(page.get_by_text("Editing against revision 1.", exact=True)).to_be_visible()

    first.get_by_role("textbox", name="Note text").fill("Receipt verified by first editor.")
    second.get_by_role("textbox", name="Note text").fill("Keep second editor's words.")
    first.get_by_role("button", name="Save note").press("Enter")
    expect(first.get_by_role("status")).to_have_text("Saved revision 2.")
    with second.expect_response(lambda response: response.url == endpoint and
                                response.request.method == "PUT") as rejected:
        second.get_by_role("button", name="Save note").press("Enter")
    assert rejected.value.status == 412
    expect(second.get_by_role("heading", name="Review server revision 2")).to_be_visible()
    expect(second.locator("blockquote")).to_have_text("Receipt verified by first editor.")
    expect(second.get_by_role("textbox", name="Note text")).to_have_value("Keep second editor's words.")
    expect(second.get_by_role("button", name="Save note")).to_be_disabled()
    second.get_by_role("button", name="Keep my edit for review").press("Enter")
    expect(second.get_by_role("textbox", name="Note text")).to_be_focused()
    assert second.request.get(endpoint).json() == {"text": "Receipt verified by first editor.", "revision": 2}
    second.get_by_role("button", name="Save note").press("Enter")
    expect(second.get_by_role("status")).to_have_text("Saved revision 3.")

    first.get_by_role("textbox", name="Note text").fill("Discard this stale edit.")
    first.get_by_role("button", name="Save note").press("Enter")
    expect(first.get_by_role("heading", name="Review server revision 3")).to_be_visible()
    first.get_by_role("button", name="Use the server copy").press("Enter")
    expect(first.get_by_role("textbox", name="Note text")).to_have_value("Keep second editor's words.")
    assert first.request.get(endpoint).json() == {"text": "Keep second editor's words.", "revision": 3}
    first.close()
    second.close()
    print("Two independent browser editors: real 412, both texts retained for review, explicit save, and discard without writing.")


def verify(origin):
    with sync_playwright() as playwright:
        options = {}
        if executable := os.environ.get("TRAINING_CHROMIUM"):
            options["executable_path"] = executable
        browser = playwright.chromium.launch(**options)
        browser_version = browser.version
        context = browser.new_context(viewport={"width": 320, "height": 780})
        page = context.new_page()
        writes = []
        page.on("request", lambda request: writes.append(request.method)
                if request.method != "GET" or request.post_data else None)
        page.goto(origin + "drafts")
        heading = page.get_by_role("heading", name="Recovering per-ticket drafts")
        textarea = page.get_by_role("textbox", name="Note draft")
        expect(heading).to_be_visible()
        expect(textarea).to_have_value("Waiting for receipt.")
        textarea.fill("Keep refund work")
        expect(page.get_by_role("status")).to_contain_text("Draft saved in this browser")
        page.get_by_role("button", name="Address", exact=True).press("Enter")
        expect(textarea).to_have_value("Confirm delivery address.")
        textarea.fill("Keep address work")
        page.get_by_role("button", name="Refund", exact=True).press("Enter")
        expect(textarea).to_have_value("Keep refund work")
        page.reload()
        expect(textarea).to_have_value("Keep refund work")
        expect(page.get_by_role("status")).to_contain_text("Draft restored")

        page.get_by_role("link", name="Open updated refund revision").press("Enter")
        expect(textarea).to_have_value("Receipt verified on the server.")
        expect(textarea).to_have_attribute("readonly", "")
        expect(page.get_by_text("Keep refund work", exact=True)).to_be_visible()
        page.get_by_role("button", name="Use saved draft").press("Enter")
        expect(textarea).to_have_value("Keep refund work")
        expect(textarea).to_be_focused()
        page.reload()
        expect(textarea).to_have_value("Keep refund work")
        page.get_by_role("button", name="Discard local draft").press("Enter")
        page.reload()
        expect(textarea).to_have_value("Receipt verified on the server.")
        page.get_by_role("button", name="Address", exact=True).press("Enter")
        expect(textarea).to_have_value("Keep address work")
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert writes == [], writes
        context.close()

        denied = browser.new_context()
        denied.add_init_script("""
          Storage.prototype.setItem = function () {
            throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
          };
        """)
        page = denied.new_page()
        page.goto(origin + "drafts")
        textarea = page.get_by_role("textbox", name="Note draft")
        textarea.fill("Unsaved in this tab")
        expect(page.get_by_role("status")).to_contain_text("only in this tab")
        page.get_by_role("button", name="Address", exact=True).click()
        page.get_by_role("button", name="Refund", exact=True).click()
        expect(textarea).to_have_value("Unsaved in this tab")
        page.reload()
        expect(textarea).to_have_value("Waiting for receipt.")
        # Regression: the starter optimistic-board route still renders.
        page.goto(origin)
        expect(page.get_by_role("heading", name="Optimistic support board")).to_be_visible()
        print(f"Chromium {browser_version}: 320px, keyboard, record isolation, reload, explicit revision review and denied storage passed.")
        verify_versioned_save(browser, origin)
        browser.close()


def verify_profile_restart(origin):
    """Use new browser processes and only disk-backed profile state, not a state export."""
    with TemporaryDirectory(prefix="training-react-draft-") as folder, sync_playwright() as playwright:
        root = Path(folder)
        options = {"viewport": {"width": 320, "height": 780}}
        if executable := os.environ.get("TRAINING_CHROMIUM"):
            options["executable_path"] = executable
        unexpected = []

        @contextmanager
        def editor(profile, revision=""):
            context = playwright.chromium.launch_persistent_context(root / profile, **options)
            try:
                page = context.pages[0] if context.pages else context.new_page()
                context.route("**/*", lambda route: route.continue_()
                              if route.request.url.startswith(origin) else route.abort())
                page.on("request", lambda request: unexpected.append(request.method)
                        if request.method != "GET" or request.post_data else None)
                page.goto(origin + "drafts" + revision)
                expect(page.get_by_role("heading", name="Recovering per-ticket drafts")).to_be_visible()
                yield page, page.get_by_role("textbox", name="Note draft")
            finally:
                # Closing a persistent context closes its browser process as well.
                context.close()

        sample = "Synthetic refund draft before closing Chromium."
        with editor("writer") as (page, note):
            expect(note).to_have_value("Waiting for receipt.")
            note.fill(sample)
            expect(page.get_by_role("status")).to_have_text("Draft saved in this browser, not on the server.")

        # Same origin at the same port, but no shared browser storage directory.
        with editor("independent") as (page, note):
            expect(note).to_have_value("Waiting for receipt.")
            expect(page.get_by_text(sample, exact=True)).to_have_count(0)

        with editor("writer") as (page, note):
            expect(note).to_have_value(sample)
            expect(page.get_by_role("status")).to_have_text("Draft restored from this browser.")
            page.get_by_role("button", name="Address", exact=True).press("Enter")
            expect(note).to_have_value("Confirm delivery address.")

        with editor("writer", "?revision=2") as (page, note):
            expect(note).to_have_value("Receipt verified on the server.")
            expect(note).to_have_attribute("readonly", "")
            expect(page.get_by_role("complementary", name="Draft from a different revision")
                   .locator("blockquote")).to_have_text(sample)
            page.get_by_role("button", name="Discard local draft").press("Enter")
            expect(note).to_be_focused()
            expect(page.get_by_role("status")).to_have_text("Draft removed. Showing the current server text.")

        with editor("writer", "?revision=2") as (page, note):
            expect(note).to_have_value("Receipt verified on the server.")
            expect(note).to_be_editable()
            expect(page.get_by_text(sample, exact=True)).to_have_count(0)
            expect(page.get_by_role("button", name="Use saved draft")).to_have_count(0)

        assert unexpected == [], unexpected
        print("Fresh Chromium processes: same-profile draft restore, independent profile isolation, "
              "stale review and persisted discard; fixture sent no HTTP mutation.")


if __name__ == "__main__":
    child, origin = serve()
    try:
        verify(origin)
        verify_profile_restart(origin)
    finally:
        stop(child)

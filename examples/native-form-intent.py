"""Optional Chromium exercise: actual keyboard submission with scripts disabled."""
import os
import subprocess
import urllib.error
import urllib.request

from playwright.sync_api import expect, sync_playwright

with subprocess.Popen(
    ["node", "examples/native-form-intent.mjs"], text=True, stdout=subprocess.PIPE
) as server:
    try:
        url = server.stdout.readline().split()[1]
        with sync_playwright() as engine:
            browser = engine.chromium.launch(executable_path=os.environ.get("TRAINING_CHROMIUM"))
            page = browser.new_page(java_script_enabled=False, viewport={"width": 320, "height": 700})
            page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url + "/") else route.abort())
            requests = []
            page.on("request", lambda req: requests.append(req))
            page.goto(url)
            field = page.get_by_label("Warehouse code")
            field.focus()
            page.keyboard.press("Enter")
            expect(page).to_have_url(url + "/preview?warehouse=&intent=preview")
            expect(page.get_by_text("Preview only. Nothing saved.")).to_be_visible()
            page.goto(url)
            page.keyboard.press("Tab")
            expect(field).to_be_focused()
            page.keyboard.press("Tab")
            expect(page.get_by_role("button", name="Preview count")).to_be_focused()
            page.keyboard.press("Tab")
            confirm = page.get_by_role("button", name="Confirm count")
            expect(confirm).to_be_focused()
            page.keyboard.press("Enter")
            expect(field).to_be_focused()  # Browser focuses first invalid field.
            expect(page).to_have_url(url + "/")
            assert not any(req.method == "POST" for req in requests)
            page.keyboard.type("ABC")
            confirm.focus()
            page.keyboard.press("Enter")
            expect(page).to_have_url(url + "/confirm")
            expect(page.get_by_text("Confirmation accepted", exact=False)).to_be_visible()
            posts = [req for req in requests if req.method == "POST"]
            assert len(posts) == 1 and posts[0].post_data == "warehouse=ABC&intent=confirm"
            print(f"PASS Chromium {browser.version}: preview on Enter, validation, explicit POST and serialization")
            browser.close()

        for payload in (b"warehouse=&intent=confirm", b"warehouse=ABC&intent=preview",
                        b"warehouse=ABC&intent=confirm&intent=preview"):
            try:
                urllib.request.urlopen(urllib.request.Request(url + "/confirm", data=payload), timeout=5)
            except urllib.error.HTTPError as error:
                assert error.code == 422, error.code
                error.close()
            else:
                raise AssertionError("Server accepted invalid confirmation")
        print("PASS independent server validation for invalid data, wrong and duplicate intent")
    finally:
        server.terminate()
        server.wait(timeout=5)

"""Exercise the shipped UI in desktop WebKit with an iPhone-sized viewport."""
from pathlib import Path
from PIL import Image
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.webkit.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.on("pageerror", lambda error: print("Page error:", error, flush=True))
    page.goto("http://localhost:8080")
    frames = TemporaryDirectory()
    target = Path(frames.name)
    page.get_by_role("button", name="Create vault").wait_for()
    page.screenshot(path=target / "create.png")
    password = "sample-only-test-passphrase"
    page.locator("#pass").fill(password)
    page.locator("#confirmPass").fill(password)
    page.get_by_role("button", name="Create vault").click()
    try:
        page.locator("#inside").wait_for(timeout=10000)
    except Exception:
        print(page.locator("body").inner_text(), flush=True)
        raise
    content = b"PocketFold example file"
    def visibility(hidden):
        page.evaluate("""hidden => {
          Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
          document.dispatchEvent(new Event('visibilitychange'));
        }""", hidden)

    with page.expect_file_chooser() as chooser:
        page.locator("#file").click()
    visibility(True)
    visibility(False)
    chooser.value.set_files(
        {"name": "example.txt", "mimeType": "text/plain", "buffer": content}
    )
    try:
        page.get_by_text("Saved 1 of 1 to this device.").wait_for(timeout=10000)
    except Exception:
        print(page.locator("body").inner_text(), flush=True)
        raise
    page.get_by_text("example.txt", exact=True).wait_for()
    page.screenshot(path="assets/import.png")
    assert page.locator("#inside").is_visible()
    visibility(True)
    assert page.locator("#gate").is_visible()
    visibility(False)
    page.screenshot(path=target / "locked.png")
    images = [Image.open(path).convert("RGB") for path in (target / "create.png", "assets/import.png", target / "locked.png")]
    images[0].save("assets/demo.gif", save_all=True, append_images=images[1:], duration=1800, loop=0)
    frames.cleanup()
    page.reload()
    page.locator("#pass").fill(password)
    page.get_by_role("button", name="Unlock vault").click()
    with page.expect_download() as download:
        page.get_by_role("button", name="Export copy").click()
    assert Path(download.value.path()).read_bytes() == content
    browser.close()

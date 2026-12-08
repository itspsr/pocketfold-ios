"""Capture the batch-import walkthrough using disposable files in WebKit."""
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from playwright.sync_api import sync_playwright

output = Path("assets")
with sync_playwright() as engine, TemporaryDirectory() as directory:
    browser = engine.webkit.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto("http://127.0.0.1:8080/app/")
    password = "disposable-gallery-passphrase"
    page.locator("#pass").fill(password)
    page.locator("#confirmPass").fill(password)
    page.get_by_role("button", name="Create vault").click()
    page.get_by_text("No files yet.", exact=True).wait_for()
    frames = []

    def capture(name):
        path = Path(directory) / (name + ".png")
        page.screenshot(path=path)
        with Image.open(path) as image:
            frames.append(image.convert("RGB"))
        return path

    capture("empty")
    files = [{"name": name, "mimeType": "text/plain", "buffer": b"PocketFold demo"} for name in ("Field notes.txt", "Trip checklist.txt")]
    page.locator("#file").set_input_files(files)
    page.get_by_text("Saved 2 of 2 to this device.").wait_for()
    page.get_by_text("Trip checklist.txt", exact=True).wait_for()
    capture("receipt").replace(output / "batch-import.png")
    page.get_by_role("button", name="Lock vault").click()
    page.get_by_role("button", name="Unlock vault").wait_for()
    capture("lock").replace(output / "locked-vault.png")
    page.locator("#pass").fill(password)
    page.get_by_role("button", name="Unlock vault").click()
    page.get_by_text("Field notes.txt", exact=True).wait_for()
    capture("returned")
    frames[0].save(output / "batch-walkthrough.gif", save_all=True, append_images=frames[1:], duration=[1200, 2600, 1600, 2000], loop=0)
    with Image.open(output / "batch-walkthrough.gif") as animation:
        assert animation.n_frames == 4
    browser.close()

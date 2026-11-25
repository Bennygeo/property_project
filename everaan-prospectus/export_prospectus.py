import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_DIR = Path(r"c:\Users\Benny\Desktop\the property project\everaan-prospectus")
HTML_PATH = BASE_DIR / "index.html"
PDF_PATH = BASE_DIR / "Everaan_Corporate_Prospectus_A4.pdf"
PREVIEWS_DIR = BASE_DIR / "previews"
PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)

KEY_PAGES = [1, 3, 6, 11, 13, 17, 20]


def find_browser_executable():
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return None


def main():
    url = HTML_PATH.as_uri()
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(headless=True)
        except Exception:
            exe = find_browser_executable()
            if not exe:
                raise
            browser = p.chromium.launch(headless=True, executable_path=exe)

        page = browser.new_page(viewport={"width": 900, "height": 1273}, device_scale_factor=2)
        page.goto(url, wait_until="networkidle")
        page.evaluate("() => document.fonts.ready")
        page.wait_for_timeout(500)

        page.pdf(
            path=str(PDF_PATH),
            print_background=True,
            prefer_css_page_size=True,
        )

        pages = page.locator("section.page")
        for p_num in KEY_PAGES:
            loc = pages.nth(p_num - 1)
            loc.scroll_into_view_if_needed()
            page.wait_for_timeout(80)
            loc.screenshot(path=str(PREVIEWS_DIR / f"page_{p_num:02d}.png"))

        browser.close()

    size_mb = PDF_PATH.stat().st_size / (1024 * 1024)
    pdf_bytes = PDF_PATH.read_bytes()
    page_count = len(re.findall(rb"/Type\s*/Page\b(?!s)", pdf_bytes))
    print(f"PDF exported: {PDF_PATH} ({size_mb:.2f} MB, {page_count} pages)")
    print(f"Captured {len(KEY_PAGES)} previews in {PREVIEWS_DIR}")


if __name__ == "__main__":
    main()

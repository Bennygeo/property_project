import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_DIR = Path(r"c:\Users\Benny\Desktop\the property project\everaan-brand-presentation")
HTML_PATH = BASE_DIR / "index.html"
PDF_PATH = BASE_DIR / "Everaan_Brand_Identity_Presentation.pdf"
PREVIEWS_DIR = BASE_DIR / "previews"
PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)

KEY_SLIDES = [1, 4, 7, 8, 9, 10, 11, 12, 13, 14]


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

        page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=2)
        page.goto(url, wait_until="networkidle")
        page.evaluate("() => document.fonts.ready")
        page.wait_for_timeout(500)

        # Export print-ready 16:9 PDF
        page.pdf(
            path=str(PDF_PATH),
            print_background=True,
            prefer_css_page_size=True,
        )

        # Capture screenshots of key slides in presentation mode
        page.evaluate("() => { if (!document.body.classList.contains('presentation-mode')) toggleMode(); }")
        for s_num in KEY_SLIDES:
            page.evaluate(f"() => showSlide({s_num - 1})")
            page.wait_for_timeout(120)
            out_png = PREVIEWS_DIR / f"slide_{s_num:02d}.png"
            page.screenshot(path=str(out_png))

        browser.close()

    size_mb = PDF_PATH.stat().st_size / (1024 * 1024)
    pdf_bytes = PDF_PATH.read_bytes()
    # Count PDF /Type /Page objects (excluding /Pages)
    page_count = len(re.findall(rb"/Type\s*/Page\b(?!s)", pdf_bytes))
    print(f"PDF exported: {PDF_PATH} ({size_mb:.2f} MB, {page_count} pages)")
    print(f"Captured {len(KEY_SLIDES)} slide previews in {PREVIEWS_DIR}")


if __name__ == "__main__":
    main()

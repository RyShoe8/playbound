"""Read-only local Playwright checks. Requires Python Playwright and Chromium."""
import argparse
import json
import shutil
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright


def verify(browser, origin, width, baseline):
    page = browser.new_page(viewport={"width": width, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)[:180]))
    # Keep third-party tracking out of local checks, including video players.
    host = urlparse(origin).netloc
    page.route("**/*", lambda route: route.continue_() if urlparse(route.request.url).netloc == host else route.abort())
    for path, selector in [
        ("/games/openra", "#play-options"),
        ("/games/openra/editions/combined-arms", "#edition-requirements"),
        ("/mods/openra-combined-arms", "#mod-requirements"),
        ("/games/supertux", None),
    ]:
        response = page.goto(urljoin(origin, path), wait_until="domcontentloaded", timeout=90000)
        assert response and response.status == 200, path
        page.locator("h1").wait_for(timeout=30000)
        assert page.locator("h1").count() == 1
        if selector:
            panel = page.locator(selector)
            if baseline:
                assert not panel.count(), "Expected the rollback settings"
            else:
                panel.wait_for()
                panel.scroll_into_view_if_needed()
        if path.startswith("/games/") and "/editions/" not in path and not baseline:
            nav = page.locator('nav[aria-label="Game sections"]')
            for label in ["Support", "Community", "More"]:
                summary = nav.locator("summary", has_text=label)
                summary.focus()
                summary.press("Enter")
                assert nav.locator("details[open]").count() == 1
                page.keyboard.press("Tab")
                link = page.locator(":focus")
                assert link.is_visible() and link.get_attribute("href")
                summary.press("Enter")
        matrix = page.locator("#edition-comparison")
        if path == "/games/supertux":
            assert not matrix.count()
        if path == "/games/openra" and not baseline:
            if not matrix.evaluate("e => e.open"):
                matrix.locator("summary").click()
            if width < 640:
                choices = matrix.locator("select")
                before = matrix.locator("dl").inner_text()
                choices.last.select_option("2")
                page.wait_for_function("text => document.querySelector('#edition-comparison dl').innerText !== text", arg=before)
            else:
                assert matrix.locator("table").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, path)
        assert not errors, errors
        info = page.evaluate("""() => {
          const nav = performance.getEntriesByType('navigation')[0];
          return { domReadyMs: Math.round(nav.domContentLoadedEventEnd),
            requests: performance.getEntriesByType('resource').length,
            htmlBytes: nav.decodedBodySize };
        }""")
        print(json.dumps(dict(path=path, width=width, baseline=baseline, **info)), flush=True)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("origin")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as runtime:
        chromium = runtime.chromium.launch(executable_path=shutil.which("chromium"), headless=True)
        for size in [360, 768, 1440]:
            verify(chromium, args.origin, size, args.baseline)
        chromium.close()

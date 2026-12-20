"""Anonymous template audit. Run from platform against next start. No page JavaScript."""
import argparse
import csv
import json
from pathlib import Path
import re
import shutil
import sys
from urllib.parse import urlsplit
from xml.etree import ElementTree
from playwright.sync_api import sync_playwright

REDIRECT = {"/games", "/new", "/report-bug", "/controller", "/free-games", "/servers",
            "/games/[slug]/play", "/games/[slug]/servers"}
PRIVATE = {"/forgot-password", "/friends", "/launch", "/launcher/auth", "/launcher/discord-linked",
           "/library", "/link", "/login", "/looking-to-party", "/party/[id]", "/profile",
           "/reset-password", "/search", "/signup", "/users/[username]", "/verify-email",
           "/welcome", "/events/[id]"}
FORM = {"/events/create", "/feedback", "/submit-game", "/submit-mod", "/submit-edition"}
ROOT = Path("src/app")


def inventory():
    for file in sorted(ROOT.rglob("page.tsx")):
        key = "/" + file.parent.relative_to(ROOT).as_posix().removesuffix(".")
        parts = key.split("/")
        layouts = [folder / "layout.tsx" for folder in file.parents
                   if ROOT in folder.parents and (folder / "layout.tsx").is_file()]
        code = "\n".join(p.read_text() for p in [file, *layouts])
        if key in REDIRECT:
            policy = "redirect"
            ok = bool(re.search(r"(?:permanentRedirect|redirect)\(", code))
        elif key in PRIVATE or parts[1] in {"admin", "developer", "controller", "c"} or key.startswith("/hosting/servers"):
            policy = "noindex"
            ok = bool(re.search(r"privateMetadata\(|index:\s*false|noIndex:\s*true", code))
        else:
            policy = "public form" if key in FORM else "public"
            ok = "pageMetadata(" in code or "canonical:" in code or "guideMetadata(" in code or "metadataFor(" in code
        yield key, policy, ok


def sitemap(request, origin, url, seen):
    if url in seen or not url.startswith("/sitemap") or "//" in url:
        raise ValueError("Unexpected sitemap location " + url)
    seen.add(url)
    response = request.get(origin + url, max_redirects=0)
    if not response.ok:
        raise ValueError(f"{url} returned {response.status}")
    root = ElementTree.fromstring(response.body())
    paths = [urlsplit(el.text).path or "/" for el in root.findall(".//{*}loc")]
    if root.tag.endswith("sitemapindex"):
        return [item for path in paths for item in sitemap(request, origin, path, seen)]
    return paths


def inspect(page, origin, path, preview, canonical_host):
    response = page.goto(origin + path, wait_until="load", timeout=90000)
    issues = []
    def require(value, why):
        if not value:
            issues.append(why)
    require(response.status == 200, str(response.status))
    require(urlsplit(page.url).path == path, "redirect")
    require(page.locator("html[lang]").count(), "language")
    headings = page.locator("h1:visible")
    require(headings.count() == 1 and headings.first.inner_text().strip(), "visible H1")
    require(not page.locator("[data-page-loading]:visible").count(), "visible loading placeholder")
    require(page.locator("head title").count() == 1 and page.title().strip(), "head title")
    def values(selector, attr="content"):
        return page.locator(selector).evaluate_all("(nodes, a) => nodes.map(n => n.getAttribute(a) || '')", attr)
    robots = ",".join(values('meta[name=robots],meta[name=googlebot]') + [response.headers.get("x-robots-tag", "")])
    require(("noindex" in robots.lower()) == preview, "robots")
    canonical = values('link[rel=canonical]', 'href')
    require(canonical == [canonical_host + path] or (path == "/" and canonical == [canonical_host]), "canonical")
    for name in ["description", "viewport", "twitter:card", "twitter:image", "twitter:image:alt",
                 "og:title", "og:description", "og:image", "og:image:alt", "og:url"]:
        data = values(f'head meta[name="{name}"], head meta[property="{name}"]')
        require(data and all(value.strip() for value in data), name)
        if name == "og:url":
            require(data == canonical, "social URL mismatch")
    imgs = values("img", "alt")
    require(all(alt.strip() and not re.search(r"\b(?:undefined|null)\b|^(?:image|photo|cover|screenshot)$", alt, re.I)
                for alt in imgs), "image alt")
    blocks = page.locator('script[type="application/ld+json"]').all_text_contents()
    require(blocks, "structured data")
    for block in blocks:
        json.loads(block)
    require(page.locator("a[href]:visible").count(), "visible links")
    return issues, len(imgs), page.title()


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("origin")
    args.add_argument("--strict", action="store_true", help="Fail for public templates without an example")
    args.add_argument("--preview", action="store_true")
    args.add_argument("--canonical", default="https://playbound.club")
    args.add_argument("--agent", default="OAI-SearchBot")
    args.add_argument("--samples", type=Path, help="Extra public URL paths as a JSON array")
    args.add_argument("--output", type=Path, required=True)
    options = args.parse_args()
    origin = options.origin.rstrip("/")
    routes = list(inventory())
    failures = 0
    with sync_playwright() as pw, options.output.open("w", newline="") as file:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        context = browser.new_context(java_script_enabled=False, user_agent=options.agent)
        context.route("**/*", lambda r: r.continue_() if r.request.resource_type in {"document", "stylesheet"} and
                      r.request.url.startswith(origin + "/") else r.abort())
        paths = sitemap(context.request, origin, "/sitemap.xml", set())
        if len(paths) != len(set(paths)):
            print("Duplicate sitemap locations")
            failures += 1
        samples = json.loads(options.samples.read_text()) if options.samples else []
        if not isinstance(samples, list) or not all(
            isinstance(p, str) and p.startswith("/") and not p.startswith("//") and not urlsplit(p).netloc
            for p in samples
        ):
            args.error("--samples requires a JSON array of local paths")
        writer = csv.writer(file)
        writer.writerow(["Template", "Policy", "Source", "Sample", "No-JS check", "Images", "Title"])
        for template, policy, ok in routes:
            pattern = re.sub(r"\[[^/]+?\]", "[^/]+", template)
            def matches(path):
                return re.fullmatch(pattern, path) and (template == path or not any(path == key for key, _, _ in routes))
            candidates = [p for p in paths if matches(p)]
            example = ""
            issues = [] if ok else ["missing policy"]
            if policy in {"noindex", "redirect"} and candidates:
                issues.append("excluded URL in sitemap")
            if policy.startswith("public"):
                if "[" not in template:
                    example = template
                    if policy == "public" and template not in paths:
                        issues.append("missing from sitemap")
                else:
                    example = next((p for p in samples + candidates if matches(p)), "")
            if options.strict and policy.startswith("public") and not example:
                issues.append("no public sample")
            count, title = "", ""
            if example:
                page = context.new_page()
                try:
                    errors, count, title = inspect(page, origin, example, options.preview, options.canonical.rstrip("/"))
                    issues.extend(errors)
                except Exception as error:
                    issues.append(str(error).splitlines()[0][:150])
                finally:
                    page.close()
            if issues:
                failures += 1
                print(template, issues, flush=True)
            result = ", ".join(issues) or ("passed" if example else "no public sample" if policy == "public" else "source only")
            writer.writerow([template, policy, "passed" if ok else "failed", example, result, count, title])
            file.flush()
        browser.close()
    print(f"{len(routes)} templates, {len(paths)} sitemap paths, {failures} errors")
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())

# Checking template SEO

Run the following from `platform` against a running optimized build with a test database. Use Python 3.10 or newer, the Python Playwright package, and Chromium (`python -m playwright install chromium` if the system has no Chromium).

```sh
python scripts/check-template-seo.py http://127.0.0.1:3000 --output /tmp/templates.csv
```

The report lists every App Router page, the expected indexing policy, and its source check. Private and redirect routes receive source and sitemap checks only. For each public template, the script opens one anonymous example with JavaScript disabled and stylesheets enabled. It checks the heading, loading state, links, title, language, viewport, canonical, description, indexing directives, social metadata, image alternatives and JSON-LD syntax. It checks image attributes without downloading the images.

Use `--preview` when the server sends a sitewide noindex directive. The canonical origin defaults to https://playbound.club. Use `--agent Googlebot` or `--agent Bingbot` to repeat the default OAI-SearchBot audit with another user agent.

For public records outside the sitemap, pass `--samples paths.json` containing a JSON array of published paths such as `["/games/openra", "/games/openra/discussion/example"]`. Samples take priority over sitemap paths. Use `--strict` to fail if any public template lacks an example. Keep test records in an isolated database.

Repeat the browser audit after framework or CSS upgrades. The root layout's no-script fallback depends on React's streamed segment identifiers and Tailwind's base layer. Searching the raw response for headings alone can miss hidden content. Use `node scripts/check-site-seo.cjs https://playbound.club` after deployment to check production redirects, selected schema types and AI discovery endpoints.

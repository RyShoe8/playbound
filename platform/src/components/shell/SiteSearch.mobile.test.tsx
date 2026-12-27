import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SiteSearch } from "./SiteSearch";

// The Linux CI image includes Chrome. Use real CSS layout and focus matching
// in isolated frames so the test doesn't need a running site or any accounts.
const chrome = "/usr/bin/google-chrome";
it.skipIf(!existsSync(chrome))("frames only mobile global search in gold, leaving other inputs alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "pb-mobile-search-"));
  try {
    const css = ["src/app/warm-preview.css", "src/app/mobile-cards.css", "public/library-owned/preview.css"]
      .map(file => readFileSync(file, "utf8")).join("\n");
    const form = renderToStaticMarkup(<SiteSearch placeholder="Search…" />);
    const page = join(dir, "search.html");
    writeFileSync(page, `<!doctype html><html data-warm-preview data-pb="navigation catalog">
      <style>*{box-sizing:border-box;margin:0;padding:0} ${css}</style>
      <body><header class="new-topbar">
        <details class="new-mobile-menu"><summary>Menu</summary></details>
        ${form}<div class="pb-top-actions"><a class="new-signup">Sign up</a></div>
      </header><input id="other" type="search"><output></output>
      <script>
        const other = document.querySelector('#other');
        const rows = [320,375,430,1024].map(width => {
          const frame = document.createElement("iframe");
          frame.style.border = "0";
          frame.width = width; frame.height = 180; document.body.append(frame);
          const doc = frame.contentDocument;
          doc.open();
          doc.write('<!doctype html><html data-warm-preview data-pb="navigation catalog"><style>' +
            document.querySelector('style').textContent + '</style><body>' +
            document.querySelector('header').outerHTML + other.outerHTML);
          doc.close();
          const bar = doc.querySelector("form"), box = bar.querySelector("input");
          box.focus();
          const style = frame.contentWindow.getComputedStyle(bar);
          const field = frame.contentWindow.getComputedStyle(box);
          // Chrome can report the default medium width for an outline with style none.
          const outline = s => s.outlineStyle === "none" ? "none" :
            [s.outlineStyle, s.outlineWidth, s.outlineColor].join(" ");
          const result = [frame.contentWindow.innerWidth, outline(style), outline(field),
            bar.getBoundingClientRect().right <= width, box.getBoundingClientRect().width >= 90];
          const sibling = doc.querySelector('#other');
          sibling.focus();
          result.push(outline(frame.contentWindow.getComputedStyle(sibling)));
          return result;
        });
        document.querySelector("output").textContent = JSON.stringify(rows);
      </script></body></html>`);
    const dom = execFileSync(chrome, [
      "--headless", "--disable-background-networking", "--disable-gpu", "--no-first-run",
      "--user-data-dir=" + join(dir, "profile"), "--dump-dom", pathToFileURL(page).href,
    ], { encoding: "utf8", timeout: 35000, stdio: ["ignore", "pipe", "pipe"] });
    const rows = JSON.parse(dom.match(/<output>([^<]+)<\/output>/)?.[1] ?? "[]");
    const gold = "solid 3px rgb(255, 219, 134)";
    expect(rows).toEqual([320,375,430,1024].map(width => [
      width, width < 800 ? gold : "none", width < 800 ? "none" : gold,
      true, true, gold,
    ]));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}, 45000);

it.skipIf(!existsSync(chrome))("updates the mounted search box as you type without a request per key", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pb-typeahead-"));
  try {
    // Run the real input, React state, fetch cache and scorer in Chrome. Only
    // replace Next's router and decorative icons for this standalone page.
    await build({
      bundle: true, jsx: "automatic", outfile: join(dir, "test.js"),
      plugins: [{
        name: "standalone",
        setup(b) {
          b.onResolve({ filter: /^(next\/link|@\/components\/icons)$/ }, args => ({
            path: args.path, namespace: "ui",
          }));
          b.onLoad({ filter: /.*/, namespace: "ui" }, () => ({
            contents: 'export default "a"; export const Search = "i", X = "i";',
          }));
        },
      }],
      stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
        import { createRoot } from "react-dom/client";
        import { flushSync } from "react-dom";
        import { SiteSearch } from "./src/components/shell/SiteSearch";
        const requests = [];
        window.fetch = async path => {
          requests.push(path);
          return { ok: true, json: async () => [
            { title: "Icebound", slug: "ice", genre: "RPG", searchTerms: "linux co-op" },
            { title: "Ice Racing", slug: "race", genre: "Racing", searchTerms: "windows" },
          ] };
        };
        const root = createRoot(document.querySelector("main"));
        flushSync(() => root.render(<SiteSearch placeholder="Search" />));
        const input = document.querySelector("input");
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        function type(query) {
          set.call(input, query);
          flushSync(() => input.dispatchEvent(new Event("input", { bubbles: true })));
          return [...document.querySelectorAll("li strong")].map(el => el.textContent);
        }
        flushSync(() => input.focus());
        function run(attempt) {
          if (!type("ice").length && attempt < 20) return setTimeout(() => run(attempt + 1), 25);
          const hits = ["ice", "iceb", "ice", "linux co-op", "absent"].map(type);
          setTimeout(() => document.querySelector("output").textContent =
            JSON.stringify({ requests, hits }), 450);
        }
        setTimeout(() => run(0), 50);
      ` },
    });
    const page = join(dir, "search.html");
    writeFileSync(page, '<!doctype html><main></main><output></output><script src="test.js"></script>');
    const dom = execFileSync(chrome, [
      "--headless", "--disable-background-networking", "--disable-gpu", "--no-first-run",
      "--user-data-dir=" + join(dir, "profile"), "--virtual-time-budget=3000",
      "--dump-dom", pathToFileURL(page).href,
    ], { encoding: "utf8", timeout: 35000, stdio: ["ignore", "pipe", "pipe"] });
    const both = ["Ice Racing", "Icebound"];
    expect(JSON.parse(dom.match(/<output>([^<]+)<\/output>/)?.[1] ?? "null")).toEqual({
      requests: ["/api/search/index"], hits: [both, ["Icebound"], both, ["Icebound"], []],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}, 45000);

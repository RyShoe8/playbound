import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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

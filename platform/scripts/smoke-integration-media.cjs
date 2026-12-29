// Local browser fixtures only. No catalog or external image requests.
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { chromium } = require(require.resolve("playwright", { paths: [path.resolve(__dirname, "../../launcher")] }));
process.chdir(path.resolve(__dirname, ".."));

async function main() {
  const component = "./src/components/admin/integrations/IntegrationMedia";
  const code = buildSync({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {IntegrationMedia} from "${component}";
      const base = {name:"Game",count:3,videos:1,editable:true,source:"Gallery",gaps:[],
        card:"/games/card.webp",poster:"/games/poster.webp",wide:"/games/fail.webp",editor:"/edit"};
      const alt = {...base, id:"1234567890abcdef12345678", name:"Alternate edition",
        shared:"Game",published:true, wide:base.card};
      createRoot(document.querySelector("main")).render(<IntegrationMedia slug="demo" rows={[base,alt]} />);
    ` },
    jsx: "automatic", bundle: true, write: false, external: ["next/navigation"],
    banner: { js: "var require=()=>({useRouter:()=>({refresh:()=>window.refreshed=true})});" },
  }).outputFiles[0].text;
  const compiler = await require("@tailwindcss/node").compile('@import "tailwindcss";', {
    base: process.cwd(), onDependency() {},
  });
  const css = compiler.build([component, "./src/components/admin/ArtworkPreview"].map(name => fs.readFileSync(name + ".tsx", "utf8")).join(" ").split(/[\s"']+/));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      page.setDefaultTimeout(5000);
      const writes = [], errors = [];
      let galleryReads = 0, images = 0;
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        const req = route.request();
        if (req.url().includes("/api/")) {
          if (req.method() === "PATCH") {
            writes.push(req.postDataJSON());
            return route.fulfill({ json: { ok: true } });
          }
          galleryReads++;
          return route.fulfill({ json: { shots: ["/games/play.webp"], wide:-1, poster:-1, revision:"r" } });
        }
        if (req.url().endsWith("/")) return route.fulfill({ contentType: "text/html", body: "<main></main>" });
        images++;
        if (req.url().includes("fail.webp")) return route.abort();
        return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"/>' });
      });
      await page.goto("https://fixture.test/");
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: code });
      await page.locator("summary").waitFor();
      assert.equal(images, 0);
      await page.locator("summary").click();
      await page.getByText("Unavailable", {exact:true}).first().waitFor();
      assert.equal(galleryReads, 0);
      const edition = page.locator("section").last();
      await edition.getByText("Check crops").click();
      await edition.getByText("Artwork across PlayBound").waitFor();
      await edition.getByText("Compare gallery").click();
      await edition.getByText("Keep shared card").waitFor();
      await edition.getByLabel("Landscape from shot 1").click();
      assert.equal(writes.length, 0);
      const overflow = await page.evaluate(() => [...document.querySelectorAll("main *")]
        .filter(el => el.getBoundingClientRect().right > innerWidth + 1).map(el => el.tagName + " " + el.className).slice(0,8));
      assert.deepEqual(overflow, []);
      await edition.getByText("Save public artwork").click();
      await page.waitForFunction(() => window.refreshed);
      assert.deepEqual(writes, [{ editionId:"1234567890abcdef12345678", revision:"r",
        change:{kind:"select",wide:0,poster:-1} }]);
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Media preview passed at " + width + "px");
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

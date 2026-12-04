/**
 * Render the macOS disk-image background in PlayBound's brand.
 *
 *   node scripts/generate-installer-art.js
 *
 * Writes assets/dmg-background.png (660×400) and @2x for Retina. Layout matches
 * the `dmg.contents` icon positions in electron-builder.js: PlayBound on the
 * left, Applications on the right, an arrow between them.
 *
 * Uses the Chromium that Playwright (a dev dependency) already provides, so the
 * logo SVG and the DM Sans / Barlow Condensed fonts render exactly as in the app.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

const ROOT = path.join(__dirname, "..");
const W = 660;
const H = 400;

function dataUrl(file, type) {
  return `data:${type};base64,${fs.readFileSync(path.join(ROOT, file)).toString("base64")}`;
}

const html = `<!doctype html><html><head><style>
@font-face { font-family: Body; src: url('${dataUrl("renderer/fonts/dm-sans.ttf", "font/ttf")}'); font-weight: 400; }
@font-face { font-family: Body; src: url('${dataUrl("renderer/fonts/dm-sans-bold.ttf", "font/ttf")}'); font-weight: 700; }
@font-face { font-family: Head; src: url('${dataUrl("renderer/fonts/barlow-condensed.ttf", "font/ttf")}'); font-weight: 700; }
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
body {
  position: relative; font-family: Body, sans-serif; color: #fff;
  background:
    radial-gradient(420px 260px at 82% -6%, rgba(56,189,248,.22), transparent 70%),
    radial-gradient(380px 240px at 6% 108%, rgba(56,189,248,.14), transparent 70%),
    #0b141d;
}
.grid { position: absolute; inset: 0; opacity: .5;
  background-image: linear-gradient(rgba(136,215,251,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(136,215,251,.06) 1px, transparent 1px);
  background-size: 33px 33px; -webkit-mask-image: radial-gradient(ellipse at 50% 0%, #000 15%, transparent 70%); }
.logo { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); width: 180px; }
.slot { position: absolute; top: 152px; width: 128px; height: 128px; border-radius: 30px;
  background: rgba(56,189,248,.06); border: 1px dashed rgba(136,215,251,.28); }
.slot.app { left: ${180 - 64}px; } .slot.apps { left: ${480 - 64}px; }
.arrow { position: absolute; top: 190px; left: 262px; width: 136px; height: 52px; }
.caption { position: absolute; top: 300px; width: 100%; text-align: center; }
.caption b { display: block; font-family: Head, sans-serif; font-size: 24px; letter-spacing: .01em; }
.caption span { display: block; margin-top: 4px; font-size: 12.5px; color: #a9b8c6; }
.tag { position: absolute; bottom: 16px; width: 100%; text-align: center; font-family: Head, sans-serif;
  font-size: 12px; letter-spacing: .18em; text-transform: uppercase; color: #74879a; }
</style></head><body>
<div class="grid"></div>
<img class="logo" src="${dataUrl("assets/logo-on-dark.svg", "image/svg+xml")}">
<div class="slot app"></div><div class="slot apps"></div>
<svg class="arrow" viewBox="0 0 136 52" fill="none">
  <defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="6" y1="0" x2="118" y2="0"><stop offset="0" stop-color="#38bdf8" stop-opacity=".15"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs>
  <path d="M6 26h112" stroke="url(#g)" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 11"/>
  <path d="M106 12l16 14-16 14" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
<div class="caption"><b>Drag PlayBound into Applications</b><span>Then open it from Launchpad or your Applications folder.</span></div>
<div class="tag">Discover. Play. Connect.</div>
</body></html>`;

(async () => {
  const browser = await chromium.launch();
  try {
    for (const scale of [1, 2]) {
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const out = path.join(ROOT, "assets", scale === 1 ? "dmg-background.png" : "dmg-background@2x.png");
      await page.screenshot({ path: out });
      console.log("wrote", path.relative(ROOT, out));
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();

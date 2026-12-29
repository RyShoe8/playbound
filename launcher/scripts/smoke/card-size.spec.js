const { test, expect, _electron } = require("@playwright/test");
const picture = require("./picture");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const CARDS = ".game-card, .mod-full-card, .edition-card, .pb-cell, #pb-recent button";
const COVERS = ".card-art, .mod-card-banner, .edition-art, .pb-art, .library-thumb, #pb-recent img:not([hidden])";

test("catalog grids fill their available width and cards keep consistent covers", async ({}, testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-cards-"));
  const env = {
    ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_REDESIGN: "1", PLAYBOUND_PREVIEW: "",
    PLAYBOUND_SMOKE_SHELF: "1", PLAYBOUND_SMOKE_LARGE: "1",
    PLAYBOUND_SMOKE_EDITIONS: "1", PLAYBOUND_SMOKE_CATALOG: "1",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, "entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  let app;
  try {
    app = await _electron.launch({ args, env });
    const page = await app.firstWindow();
    await expect(page.locator(".pb-home-lead")).toBeVisible();
    await expect(page.locator("#view-home [data-home-view='library']")).toHaveCount(0);
    await expect(page.locator("#pb-recent button").nth(5)).toBeVisible();
    const sizes = () => page.evaluate(([cards, covers]) => {
      const content = document.querySelector("#content");
      const shown = [...document.querySelectorAll(".view.active :is(" + cards + ")")]
        .filter(el => el.offsetWidth && el.offsetHeight > 20);
      const round = value => Math.round(value * 2) / 2;
      const grid = shown[0]?.closest(".game-grid");
      return {
        gridWidth: grid?.clientWidth,
        count: shown.length, content: content.clientWidth, overflow: content.scrollWidth - content.clientWidth,
        widths: [...new Set(shown.map(el => round(el.getBoundingClientRect().width)))],
        covers: [...new Set(shown.map(el => el.querySelector(covers)).filter(Boolean)
          .map(el => { const box = el.getBoundingClientRect(); return (box.width / box.height).toFixed(1); }))],
      };
    }, [CARDS, COVERS]);
    for (const [width, height] of [[1024, 700], [1440, 900], [1920, 1040]]) {
      await page.setViewportSize({ width, height });
      let size;
      for (const name of ["home", "games", "editions", "mods", "deals", "library"]) {
        await page.locator('#sidebar [data-view="' + name + '"]').first().click();
        await expect.poll(async () => (await sizes()).count, { message: name }).toBeGreaterThan(0);
        const now = await sizes();
        if (name === "home") {
          await expect(page.locator("#pb-recent button").last()).toBeVisible();
          expect(now.widths[0]).toBeCloseTo(({1024:361,1440:276.5,1920:314})[width], 0);
          const recent = page.locator("#pb-recent");
          const gap = await recent.evaluate(row => row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().right);
          expect(gap).toBeCloseTo(16, 0);
          const previous = page.getByRole("button", { name: "Previous recently played games" });
          const next = page.getByRole("button", { name: "Next recently played games" });
          await expect(recent).toHaveCSS("scrollbar-width", "none");
          await expect(previous).toBeDisabled();
          const target = await recent.evaluate(row => {
            const cards = Array.from(row.children);
            const first = cards[0].getBoundingClientRect().left;
            const hidden = cards.find(card => card.getBoundingClientRect().right > row.getBoundingClientRect().right + 1);
            return Math.min(row.scrollWidth - row.clientWidth, hidden.getBoundingClientRect().left - first);
          });
          await next.click();
          await expect.poll(() => recent.evaluate(row => row.scrollLeft)).toBeCloseTo(target, -1);
          await previous.click();
          await expect(previous).toBeDisabled();
        }
        await page.screenshot(picture(testInfo.outputPath(name + "-" + width + ".png")));
        size ??= now.widths[0];
        if (["games", "editions", "mods", "deals"].includes(name)) {
          const cols = Math.max(1, Math.floor((now.gridWidth + 16) / (264 + 16)));
          expect(now.widths, name + " at " + width).toHaveLength(1);
          expect(now.widths[0], name + " at " + width).toBeCloseTo((now.gridWidth + 16) / cols - 16, 0);
        } else {
          expect(now.widths, name + " at " + width).toEqual([size]);
        }
        expect(now.covers, name + " at " + width).toEqual(["1.8"]);
        expect(now.overflow, name + " at " + width).toBeLessThanOrEqual(1);
      }
      // Rows on a game page are narrower than the screen, and still hold the same card.
      await page.evaluate(async () => (await import("./shared.js")).api.openGameDetail("smoke-fixture", "games"));
      await expect(page.locator(".view.active .edition-card").first()).toBeVisible();
      expect((await sizes()).widths, "game page at " + width).toEqual([size]);
      const edition = page.locator(".view.active .edition-card").first();
      await edition.scrollIntoViewIfNeeded();
      await expect(edition).toHaveAttribute("data-pb-info", /.+/);
      await edition.hover();
      const info = page.locator("#pb-card-info");
      await expect(info).toBeVisible();
      await expect(info).toHaveCSS("pointer-events", "none");
      await expect(info.locator("strong")).toHaveText(await edition.locator("h3").innerText());
      await page.keyboard.press("Escape");
      await expect(info).toBeHidden();
      await page.locator(".view.active .edition-card").first().scrollIntoViewIfNeeded();
      await page.screenshot(picture(testInfo.outputPath("game-page-" + width + ".png")));
      expect(size).toBeGreaterThan(220);
      expect(size).toBeLessThan(400);
    }
  } finally {
    await app?.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
});

const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { writeManifest } = require("../../services/autoUpdate");

test("a verified edition can recover and restart offline without the previous library", async () => {
  test.setTimeout(150000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-library-restart-"));
  const previous = path.join(root, "previous");
  const slug = "smoke-fixture";
  const dir = path.join(previous, slug, "community");
  const exe = path.join(dir, "bin", "fixture.exe");
  const next = path.join(root, "games", slug, "community", "bin", "fixture.exe");
  const state = path.join(root, "installed.json");
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, PLAYBOUND_SMOKE_LIBRARY_RESTART: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.PLAYBOUND_SMOKE_SITE;
  let app, page;

  async function start(expectedExe) {
    app = await _electron.launch({ args: [path.join(__dirname, "entry.js")], env });
    page = await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.waitForLoadState("domcontentloaded");
    const installed = await page.evaluate(() => window.playbound.getInstalled());
    expect(installed.find(item => item.slug === slug)).toMatchObject({
      exe: expectedExe, editionSlug: "community", version: "2.0"
    });
    await page.keyboard.press("F9");
    const panel = page.locator("dialog.xp");
    await panel.getByRole("button", { name: "Storage", exact: true }).click();
    const storage = panel.locator(".pb-library-care");
    await expect(storage).toContainText("GiB free");
    return storage;
  }

  async function confirm(storage, label) {
    // Only answer the expected confirmation inside this isolated test process.
    await app.evaluate(({ dialog }, action) => {
      const original = dialog.showMessageBox;
      dialog.showMessageBox = async (...args) => {
        const opts = args.at(-1);
        if (opts.buttons?.[1] !== action || opts.defaultId !== 0 ||
            !opts.detail.includes("bytes") || !opts.detail.includes("fixture")) return original(...args);
        dialog.showMessageBox = original;
        return { response: 1 };
      };
    }, label);
    await storage.getByRole("button", { name: label }).click();
    await expect(storage).toContainText("Original kept.");
  }

  try {
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.mkdirSync(path.join(root, "games"));
    fs.writeFileSync(exe, "inert offline fixture");
    writeManifest(dir);
    const edition = { dir, exe, editionSlug: "community", editionName: "Community", version: "2.0" };
    const initial = JSON.stringify({ [slug]: {
      ...edition, title: "Smoke Fixture Game", preferredEditionSlug: "community", editions: { community: edition }
    } });
    fs.writeFileSync(state, initial);
    let storage = await start(exe);
    const copy = storage.getByRole("button", { name: "Copy and switch" });
    await copy.click(); // Default dialog action is Cancel.
    await expect(copy).toBeEnabled();
    expect(fs.existsSync(next)).toBe(false);
    await confirm(storage, "Copy and switch");
    expect(fs.readFileSync(next, "utf8")).toBe(fs.readFileSync(exe, "utf8"));
    expect(JSON.parse(fs.readFileSync(state, "utf8"))[slug].exe).toBe(next);
    await app.close();
    app = null;

    // Recreate the on-disk state of a power loss after the directory rename
    // but before the atomic installed.json commit.
    fs.writeFileSync(state, initial);
    const before = fs.statSync(next);
    storage = await start(exe);
    await confirm(storage, "Verify and switch");
    expect(fs.statSync(next).ino).toBe(before.ino);
    expect(fs.readFileSync(exe, "utf8")).toBe("inert offline fixture");
    await app.close();
    app = null;

    fs.renameSync(previous, path.join(root, "detached"));
    storage = await start(next);
    await expect(storage).not.toContainText("and switch");
    const record = JSON.parse(fs.readFileSync(state, "utf8"))[slug];
    expect(record.preferredEditionSlug).toBe("community");
    expect(record.editions.community.exe).toBe(next);
    expect(fs.readFileSync(next, "utf8")).toBe("inert offline fixture");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w =>
      w.webContents.send("play-experience", { slug: "smoke-fixture", phase: "preparing",
        title: "Smoke Fixture Game", edition: "Community",
        artChoices: ["https://playbound.test/missing-wide.jpg", "https://playbound.test/missing-poster.jpg"] })));
    const launch = page.locator(".xp-curtain");
    await expect(launch).toContainText("Community");
    await expect(launch).toContainText("Smoke Fixture Game");
    await expect(launch.locator("img")).toHaveCount(0);
    await launch.getByText("Hide launch screen").click();
    await expect(launch).toHaveCount(0);
    expect(fs.existsSync(path.join(root, "runtime-errors.log"))).toBe(false);
  } finally {
    if (app) await app.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
});

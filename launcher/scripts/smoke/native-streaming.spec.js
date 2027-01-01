const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
test("Devices links the selected Nightjar PC and keeps a guest invite out of navigation", async () => {
  const env = {
    ...process.env,
    PLAYBOUND_SMOKE_ROOT: fs.mkdtempSync(path.join(os.tmpdir(), "pb-stream-ui-")),
    PLAYBOUND_SMOKE_SHELF: "1",
    PLAYBOUND_SMOKE_REVISION: "1",
    PLAYBOUND_PREVIEW: "",
    PLAYBOUND_REDESIGN: "1",
    PLAYBOUND_SMOKE_STREAMING: "1",
    PLAYBOUND_SMOKE_EDITIONS: "1",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, "entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  const app = await _electron.launch({ args, env });
  try {
    const page = await app.firstWindow();
    await page.locator('#sidebar [data-view="games"]').first().click();
    await page.locator("#view-games .card-title-text").first().click();
    const play = page.locator("#act-play-remote");
    await play.click({ timeout: 8000 });
    await expect.poll(() => app.evaluate(() => globalThis.streamAttempts.length)).toEqual(1);
    const [started] = await app.evaluate(() => globalThis.streamAttempts);
    expect(started.linked).toBe(true);
    expect(started.opts.hostDeviceId).toBe("studio-12345");
    expect(started.opts.gameSlug).toBeTruthy();
    await play.click();
    await expect.poll(() => app.evaluate(() => globalThis.streamAttempts.length)).toEqual(2);
    expect(await app.evaluate(() => globalThis.streamConnects)).toBe(1);
    await page.locator('#sidebar [data-view="games"]').first().click();
    await page.locator("#nav-editions").click({ timeout: 6000 });
    await page
      .locator("#view-editions .card-title-text")
      .filter({ hasText: "Community Fixture" })
      .first()
      .click({ timeout: 6500 });
    await page.locator("#view-edition-detail #act-play-remote").click({ timeout: 6000 });
    await expect
      .poll(() => app.evaluate(() => globalThis.streamAttempts.at(-1).opts.editionSlug))
      .toEqual("community");
    await page.locator('#sidebar [data-view="couch"]').first().click();
    const panel = page.locator("#native-streaming");
    const receiver = panel.locator(".premium-select").first();
    await receiver.locator(".premium-select-btn").click();
    await receiver.getByRole("option", { name: "Studio laptop", exact: true }).click();
    await panel.getByRole("button", { name: "Set up hosting" }).click();
    await expect(panel.getByRole("status")).toContainText("Play remotely on Studio laptop");
    await expect(panel.getByLabel("Rubylight command")).toBeHidden();
    await panel.locator("summary").filter({ hasText: "Advanced setup" }).click();
    await expect(panel.getByLabel("Rubylight command")).toHaveValue("PlayBound.exe --playbound-stream");
    const picker = panel.locator("details .premium-select").first();
    await picker.locator(".premium-select-btn").click();
    await picker.getByRole("option", { name: "Studio laptop", exact: true }).click();
    await panel.getByText("Find paired PCs").click();
    await panel.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(panel.getByRole("status")).toContainText("Play from Studio laptop");
    await panel.locator("summary").filter({ hasText: "Play with friends" }).click();
    await panel.getByText("Join with invite").click();
    const before = page.url();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Guest link").fill("https://example.invalid/guest/#" + "1".repeat(32));
    await dialog.getByText("Join stream").click();
    await expect(dialog.getByRole("status")).toHaveText("Test invitation rejected");
    expect(page.url()).toEqual(before);
    await dialog.getByText("Cancel").click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await app.close();
  }
});

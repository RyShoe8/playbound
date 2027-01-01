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
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, "entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  const app = await _electron.launch({ args, env });
  try {
    const page = await app.firstWindow();
    await page.locator('#sidebar [data-view="couch"]').first().click();
    const panel = page.locator("#native-streaming");
    await panel.getByText("Set up the gaming PC", { exact: false }).first().click();
    await expect(panel.getByLabel("Rubylight command")).toHaveValue("PlayBound.exe --playbound-stream");
    await panel.getByRole("checkbox").check();
    await panel.locator("summary").filter({ hasText: "receiving PC" }).click();
    const picker = panel
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "receiving PC" }) })
      .locator(".premium-select")
      .first();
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

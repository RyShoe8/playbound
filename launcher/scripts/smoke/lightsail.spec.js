const { test, expect, _electron } = require("@playwright/test");
const picture = require('./picture');
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

test("preview Windows and Ubuntu without credentials or cloud actions", async ({},info) => {
  test.skip(
    process.env.PLAYBOUND_CLOUD_PREVIEW_TEST !== "1" ||
      process.platform !== "win32",
    "Local, offline preview only",
  );
  const env = {
    ...process.env,
    PLAYBOUND_SMOKE_ROOT: fs.mkdtempSync(
      path.join(os.tmpdir(), "pb-lightsail-"),
    ),
    PLAYBOUND_SMOKE_HOSTING: "owner",
    PLAYBOUND_LIGHTSAIL_LIVE: "0",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    args: [
      path.join(__dirname, "entry.js"),
      "--playbound-local-host",
      "--lightsail-pilot",
    ],
    env,
  });
  try {
    const page = await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.locator("#site-my-servers").click();
    const panel = page.locator("#view-my-servers");
    await expect(panel.getByText(/Simulation only/)).toBeVisible();
    for (const os of ["ubuntu", "windows"]) {
      const system = panel
        .locator("label")
        .filter({ has: page.locator('[aria-label="System"]') });
      await system.locator(".premium-select-btn").click();
      await page
        .locator(".premium-select-item:visible")
        .filter({
          hasText: os === "ubuntu" ? "Ubuntu 24.04" : "Windows Server 2022",
        })
        .click();
      await panel.getByText("Show plans", { exact: true }).click();
      await expect(panel.getByLabel("Server", { exact: true })).toContainText(
        os === "ubuntu" ? "$24" : "$44",
      );
      await panel.getByText("Simulate deployment", { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot(picture(info.outputPath("orbit-"+os+".png")));
      await panel.getByText("Simulate deployment", { exact: true }).click();
      await expect(panel.getByText("Manage simulated server")).toBeVisible();
      if (os === "ubuntu") await panel.getByText("Reset simulation").click();
    }
    await panel.getByText("Manage simulated server").click();
    await expect(panel.getByText("Join game", { exact: true })).toHaveCount(0);
    await panel.locator('nav [data-tab="Maps"]').click();
    await panel
      .locator('select[name="map"]')
      .selectOption("oa_dm4", { force: true });
    await panel.getByText("Change now", { exact: true }).click();
    await expect(panel.locator("[data-message]")).toHaveText("Map updated.");
  } finally {
    await app.close();
  }
});

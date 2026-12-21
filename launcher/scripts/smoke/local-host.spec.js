const { test, expect, _electron } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const native = process.env.PLAYBOUND_NATIVE_TEST === "1";
test("local machine through the native server panel and overlay IPC", async () => {
  test.skip(
    process.env.PLAYBOUND_LOCAL_TEST !== "1" || process.platform !== "win32",
    "Requires the isolated PlayBound WSL test instance",
  );
  test.setTimeout(150000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-local-test-"));
  const env = {
    ...process.env,
    PLAYBOUND_SMOKE_ROOT: root,
    PLAYBOUND_SMOKE_HOSTING: "owner",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    args: [path.join(__dirname, "entry.js"), "--playbound-local-host", ...(native ? ["--native-windows"] : [])],
    env,
  });
  try {
    const page = await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.locator("#site-my-servers").click();
    const host = page.locator("#view-my-servers");
    if (native) {
      await expect(host.getByText("OpenArena on Windows")).toBeVisible();
      await expect(host.getByRole("status").filter({hasText:"127.0.0.1:27969"})).toBeVisible();
    }
    await host.getByText("Start test party", { exact: true }).click();
    await expect(
      host.getByRole("status").filter({ hasText: "Local test party ready" }),
    ).toBeVisible();
    if (native) await expect(host.getByRole("status").filter({hasText:"127.0.0.1:27969"})).toBeVisible();
    await host.getByText("End test party", { exact: true }).click();
    await page.evaluate(() => {
      window.confirm = () => true;
    });
    await host.getByText("Disconnect", { exact: true }).click();
    await host.getByRole("dialog").getByRole("button", { name: "Disconnect", exact: true }).click();
    await host.getByText("Reconnect", { exact: true }).click();
    await host.getByText("Manage OpenArena", { exact: true }).click();
    await expect(host.getByText("Join game", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() =>
        window.playbound.serverMapAction("hosted:local-openarena", {
          action: "change",
          map: "oa_dm2",
        }),
      ),
    ).toMatchObject({ current: "oa_dm2" });
    await host.locator('nav [data-tab="Maps"]').click();
    await host
      .locator('select[name="map"]')
      .selectOption("oa_dm3", { force: true });
    await host.getByText("Change now", { exact: true }).click();
    await expect(host.locator("[data-message]")).toHaveText("Map updated.");
    expect(
      await page.evaluate(() =>
        window.playbound.getServerMaps("hosted:local-openarena"),
      ),
    ).toMatchObject({ current: "oa_dm3" });
    await host.locator('nav [data-tab="Logs"]').click();
    await expect(host.locator("[data-log-output]")).toContainText("oa_dm3");
    await page.evaluate(() => {
      window.confirm = () => true;
    });
    await host.locator('[data-action="restart"]').click();
    await expect(host.locator("[data-message]")).toContainText("Restarting");
    expect(
      await page.evaluate(() =>
        window.playbound.getServerMaps("hosted:local-openarena"),
      ),
    ).toMatchObject({ current: "oa_dm3" });
    if (!native && process.env.PLAYBOUND_TEST_REINSTALL === "1") {
      await host.locator('[data-action="stop"]').click();
      await expect(host.locator('[data-action="start"]')).toBeVisible();
      await host.locator('[data-action="back"]').click();
      await host.getByText("Uninstall agent", { exact: true }).click();
      await host.getByText("Install and start", { exact: true }).click();
      await expect(host.getByText("Join game", { exact: true })).toBeVisible({
        timeout: 45000,
      });
      expect(
        await page.evaluate(() =>
          window.playbound.serverMapAction("hosted:local-openarena", {
            action: "change",
            map: "oa_dm3",
          }),
        ),
      ).toMatchObject({ current: "oa_dm3" });
      // Release the new WSL keepalive before Playwright closes its process
      // tree. Restore the idle fixture from outside Electron afterwards.
      await host.locator('[data-action="stop"]').click();
      await expect(host.locator('[data-action="start"]')).toBeVisible();
    }
  } finally {
    await app.close();
    if (!native && process.env.PLAYBOUND_TEST_REINSTALL === "1") {
      const machine = await import("../../services/selfHosted/windows.mjs");
      if (await machine.installed()) {
        const status = await machine.command({ action: "status" });
        if (!status.rooms.length)
          await machine.command({ action: "start", map: "oa_dm3" });
      }
    }
  }
});

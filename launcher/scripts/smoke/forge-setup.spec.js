const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { setupDetails } = require("../../services/selfHosted/nativePackage");

// The Windows CI image has Edge but no Playwright browser cache.
if (process.env.GITHUB_ACTIONS && process.platform === "win32") test.use({ channel: "msedge" });

async function mount(page, initial, setupError = "") {
  const setup = setupDetails("C:/Staging", "C:/Program Files");
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<main></main>" });
    if (url.pathname === "/views/localMachine.js")
      return route.fulfill({ path: path.resolve(__dirname, "../../renderer/views/localMachine.js") });
    return route.fulfill({
      contentType: "text/javascript",
      body: "export const api={}, setStatus=()=>{}, bindGamePartyButton=()=>{}, renderServerManager=()=>{}",
    });
  });
  await page.goto("http://forge.test/");
  await page.evaluate(async ({ initial, setup, setupError }) => {
    window.requests = [];
    let state = initial;
    window.playbound = { localHostRequest: async ({op}) => {
      window.requests.push(op);
      if (op === "enabled") return true;
      if (op === "destination") return {native:true, forge:true, setup:{ ...setup, currentRelease:true }};
      if (op === "overview") return state;
      if (op === "checkSetup") return {error:setupError};
      if (op === "upgradeForge" || op === "reconnect") {
        state = {connected:true, server:{online:false}, control:{status:{status:"stopped"}}};
        return {connected:true};
      }
      throw Error("Unexpected request " + op);
    }};
    const view = await import("/views/localMachine.js");
    await view.mountLocalMachine(document.querySelector("main"), {});
  }, {initial, setup, setupError});
  await expect(page.getByText(/Stop all servers in the Windows test service/)).toHaveCount(0);
  expect(await page.evaluate(() => window.requests)).not.toContain("overview");
  await page.getByRole("button",{name:"Manage Forge on this PC"}).click();
  return setup;
}

test("Forge upgrade requires explicit approval and leaves rooms stopped", async ({page}) => {
  const setup = await mount(page, {pilot:{idle:true, upgradeAvailable:true}});
  const upgrade = page.getByRole("button", {name:"Upgrade to Forge", exact:true});
  await upgrade.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(setup.space);
  await expect(dialog).toContainText(setup.titles.length + " configurations");
  await dialog.getByText("Cancel").click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.requests)).not.toContain("upgradeForge");
  await upgrade.click();
  await dialog.getByRole("button", {name:"Upgrade to Forge"}).click();
  await expect(page.getByText("Manage OpenArena")).toBeVisible();
  expect(await page.evaluate(() => window.requests.slice(-2))).toEqual(["upgradeForge","overview"]);
});

test("Forge explains low disk space before starting a download", async ({page}) => {
  await mount(page, {}, "Free at least 21 more GiB on C:");
  await expect(page.getByRole("status")).toContainText("21 more GiB");
  await page.getByText("Check again").click();
  await expect(page.getByText("Check again")).toBeEnabled();
  expect(await page.evaluate(() => window.requests)).not.toContain("connect");
});

test("Forge retries linking without reinstalling or starting OpenArena", async ({page}) => {
  await mount(page, {relink:true});
  await page.getByText("Link this PC", {exact:true}).click();
  await page.getByRole("dialog").getByRole("button", {name:"Link this PC"}).click();
  await expect(page.getByText("Manage OpenArena")).toBeVisible();
  expect(await page.evaluate(() => window.requests.slice(-2))).toEqual(["reconnect","overview"]);
});

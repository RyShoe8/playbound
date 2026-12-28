// npm run sync:ui first. All test resources stay local.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 650 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(9000);
    const renderer = path.resolve(__dirname, "../renderer");
    const resources = [
      "experience.js",
      "experience.css",
      "retro.js",
      "controllerNavigation.js",
      "hlsVideo.js",
      "library-owned/partyChoice.mjs",
      "library-owned/groupPicker.mjs",
      "library-owned/groupPicker.css",
    ];
    await page.route("**/*", (route) => {
      const asset = new URL(route.request().url()).pathname.slice(1);
      if (!asset)
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><link rel="stylesheet" href="experience.css"><link rel="stylesheet" href="library-owned/groupPicker.css"><body></body>',
        });
      if (asset === "poster")
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"></svg>',
        });
      if (!resources.includes(asset)) return route.abort();
      return route.fulfill({
        path: path.join(renderer, asset),
        contentType: asset.endsWith(".css") ? "text/css" : "text/javascript",
      });
    });
    await page.goto("https://fixture.test/");
    await page.evaluate(async () => {
      window.playbound = {
        onExperience: (fn) => {
          window.launch = fn;
        },
        experience: async () => ({ prefs: {} }),
      };
      await import("./experience.js");
      const { groupPicker } = await import("./library-owned/groupPicker.mjs");
      const friends = ["Ari", "Sam", "Taylor", "Chris"].map((username, i) => ({ id: String(i), username }));
      const games = [
        { slug: "demo", title: "Demo", editionSlug: "blue", edition: "Blue Edition" },
        { slug: "other", title: "Other", edition: "Official" },
      ];
      const { partyPlanner } = await import("./library-owned/partyChoice.mjs");
      window.invites = [];
      window.created = [];
      window.delivered = [];
      const planner = partyPlanner(
        async (data) => {
          window.created.push(data);
          return { event: { ...data, id: "plan-one" } };
        },
        async (data) => {
          window.delivered.push(data);
          if (data.friendId === "1" && window.failOne) throw Error("Try again");
        },
      );
      document.body.append(
        groupPicker(friends, {
          planner,
          openPlan: (id) => {
            window.opened = id;
          },
          find: async () => ({ games: window.changed ? [] : games }),
          party: async () => ({
            gameSlug: "demo",
            editionSlug: window.mismatch ? "red" : "blue",
            selection: { revision: 3 },
          }),
          invite: async (party, ids) => {
            window.invites.push([party.editionSlug, ids]);
            return { results: ids.map(() => ({ status: 201 })) };
          },
        }),
      );
    });
    const click = (text) => page.getByText(text, { exact: true }).click();
    await click("Find a game for the group");
    for (const name of ["Ari", "Sam", "Taylor"]) await page.getByLabel(name).check();
    assert.equal(await page.getByLabel("Chris").isDisabled(), true);
    await click("Find games for 4");
    await click("Pick for us");
    await page.getByText("Other", { exact: true }).waitFor();
    await click("Undo");
    await page.getByText("Demo", { exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => (window.mismatch = true));
    await click("Invite 3");
    await page.getByText(/different game or edition/).waitFor();
    await page.evaluate(() => {
      window.mismatch = false;
      window.changed = true;
    });
    await click("Invite 3");
    await page.getByText(/options changed/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.invites), []);
    await page.evaluate(() => (window.changed = false));
    await click("Find games for 4");
    await click("Invite 3");
    await page.getByText(/Invited to Demo/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.invites), [["blue", ["0", "1", "2"]]]);
    await page.evaluate(() => {
      window.failOne = true;
      document.querySelector(".pb-group-picker").setTime(Date.now() + 3600000, ["0", "2"]);
    });
    await page.getByText(/2 of 3 friends marked free/).waitFor();
    await click("Find games for 4");
    assert.equal(await page.evaluate(() => window.created.length), 0);
    await click("Schedule & invite 3");
    await page.getByText(/2 of 3 invited/).waitFor();
    await page.evaluate(() => {
      window.failOne = false;
    });
    await click("Retry remaining");
    await page.getByText(/Invited 3 to Demo/).waitFor();
    await click("Open plan");
    assert.equal(await page.evaluate(() => window.opened), "plan-one");
    const [plans, deliveries] = await page.evaluate(() => [window.created, window.delivered]);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].editionSlug, "blue");
    assert.equal(plans[0].visibility, "unlisted");
    assert.deepEqual(
      deliveries.map((item) => item.friendId),
      ["0", "1", "2", "1"],
    );
    assert.ok(deliveries.every((item) => item.plan.editionSlug === "blue" && item.eventId === "plan-one"));
    assert.equal(await page.evaluate(() => window.invites.length), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 720 });
    const prepare = (paths) =>
      page.evaluate(
        (paths) =>
          window.launch({
            slug: "demo",
            party: true,
            phase: "preparing",
            title: "Demo",
            edition: "Blue Edition",
            artChoices: paths.map((p) => new URL(p, location.href).href),
          }),
        paths,
      );
    await prepare(["missing", "poster"]);
    const image = page.locator(".xp-curtain img.xp-poster");
    await image.waitFor();
    assert.equal(await image.evaluate((el) => getComputedStyle(el).objectFit), "contain");
    await page.context().setOffline(true);
    await prepare(["unavailable"]);
    await page.locator(".xp-curtain img").waitFor({ state: "detached" });
    assert.match(await page.locator(".xp-curtain").innerText(), /Blue Edition/i);
    await click("Hide launch screen");
    assert.equal(await page.locator(".xp-curtain").count(), 0);
    assert.deepEqual(errors, []);
    console.log("Group choices, invitation checks, narrow layout and launch art fallbacks passed.");
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

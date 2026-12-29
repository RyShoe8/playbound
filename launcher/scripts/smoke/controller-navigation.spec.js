const {test, expect, _electron} = require("@playwright/test");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");

test("a hot-plugged pad can browse, edit a search, filter and go back in the regular launcher", async () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-pad-"));
  const env={...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_SHELF:"1",
    PLAYBOUND_SMOKE_LARGE:"1", PLAYBOUND_REDESIGN:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux" && process.env.CI) args.push("--no-sandbox");
  let app;
  try {
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await expect(page.locator(".pb-home-lead")).toBeVisible();
    const press = await require("./controller-fixture").connectPad(page);
    await press(6);
    await expect(page.locator('#sidebar [data-view="home"]')).toBeFocused();
    await press(13);
    await expect(page.locator('#sidebar [data-view="games"]')).toBeFocused();
    await press(0);
    await expect(page.locator("#games-search")).toBeFocused();
    await expect(page.locator("body")).not.toHaveClass(/xp-tv/);
    await press(0);
    await expect(page.locator(".pad-keyboard")).toBeVisible();
    await press(0);
    await expect(page.locator(".pad-keyboard output")).toHaveText("A");
    await press(1);
    // Back hides the dialog immediately. Chromium dispatches close on a later frame.
    await expect(page.locator(".pad-keyboard")).toBeHidden({timeout:1200});
    await expect(page.locator(".pad-keyboard")).toHaveCount(0);
    await expect(page.locator("#games-search")).toHaveValue("");
    await expect(page.locator("#games-search")).toBeFocused();
    // Linear navigation follows the current toolbar order from the empty search.
    await press(11);
    await expect(page.locator("button[data-filter=sort]")).toBeFocused();
    await press(11);
    await expect(page.locator("button[data-filter=genres]")).toBeFocused();
    await press(0);
    await expect(page.locator(".catalog-find")).toBeFocused();
    await press(13);
    await press(0);
    await expect(page.locator(".catalog-option[aria-pressed=true]")).toHaveCount(1);
    await press(1);
    await expect(page.locator(".catalog-menu")).toBeHidden();
    await expect(page.locator("button[data-filter=genres]")).toBeFocused();
    await press(1);
    await expect(page.locator("#view-home")).toBeVisible();
    await press(4,5);
    await expect(page.locator("dialog.xp")).toBeVisible();
    await press(1);
    await expect(page.locator("dialog.xp")).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});

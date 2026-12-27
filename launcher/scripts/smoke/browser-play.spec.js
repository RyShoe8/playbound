const { _electron, expect, test } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("browser play opens the table in the launcher without installing, hybrid games keep Install", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-browser-play-"));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_SMOKE_WEB_GAME:"1", PLAYBOUND_REDESIGN:"1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, "entry.js")];
  if (process.platform === "linux" && process.env.CI) args.push("--no-sandbox");
  let app;
  try {
    app = await _electron.launch({args,env});
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    const open = slug => page.evaluate(async slug => {
      const {api} = await import("./shared.js");
      await api.openGameDetail(slug, "games");
    }, slug);
    await open("poolsim");
    await expect(page.locator("#act-play")).toHaveText("Play Now");
    await expect(page.locator("#act-install, #install-tab-install, #act-locate")).toHaveCount(0);
    await expect(page.locator('#detail-tabs [data-tab="install"]')).toHaveText("How to play");
    await expect(page.locator("#act-library")).toBeVisible();
    await page.evaluate(() => {
      const stage = document.querySelector("#view-game-detail .game-media-stage");
      stage.replaceChildren(Object.assign(document.createElement("iframe"), {id:"preview-test", src:"about:blank"}));
    });
    await page.locator("#act-play").click();
    const frame = page.locator(".browser-game");
    const action = key => frame.locator('[data-game-action="' + key + '"]');
    const fullscreen = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes("index.html")).isFullScreen());
    const guest = (code) => app.evaluate(({webContents}, js) =>
      webContents.getAllWebContents().find(w => w.getURL() === "https://poolsim.com/")?.executeJavaScript(js), code);
    const escape = () => app.evaluate(({webContents}) => {
      const game = webContents.getAllWebContents().find(w => w.getURL() === "https://poolsim.com/");
      for (const type of ["keyDown", "keyUp"]) game.sendInputEvent({type,keyCode:"Escape"});
    });
    await expect(frame).toHaveAttribute("data-state","playing");
    await expect.poll(fullscreen).toBe(true);
    expect(await guest("document.title")).toBe("Offline pool table");
    expect(await guest("typeof window.playbound + typeof window.require")).toBe("undefinedundefined");
    await guest("window.shots = 7; window.onkeydown = () => window.shots++ ; localStorage.setItem('saved','test')");
    await expect(page.locator("#app")).toHaveCSS("opacity","0");
    await expect(page.locator("#app")).toHaveCSS("animation-play-state","paused");
    await guest("window.open('https://accounts.google.com/o/oauth2/auth?state=private-test');void 0");
    await expect(frame).toHaveAttribute("data-state","signin");
    await expect(action("resume")).toBeFocused();
    await expect(frame).toContainText("email sign-in");
    await expect(frame).not.toContainText("private-test");
    await action("resume").click();
    await expect(frame).toHaveAttribute("data-state","playing");
    await guest("location.href='/login-test';void 0");
    await expect(frame).toHaveAttribute("data-state","signin");
    await action("browser").click();
    await expect(action("cancel")).toBeFocused();
    await action("cancel").click();
    await expect(frame).toHaveAttribute("data-state","playing");
    expect(await guest("window.shots")).toBe(7);
    await escape();
    await expect(action("resume")).toBeFocused();
    await action("more").click();
    await expect(action("browser")).toBeVisible();
    await page.keyboard.press("Escape");
    await action("resume").click();
    await expect(frame).toHaveAttribute("data-state","playing");
    expect(await guest("window.shots")).toBe(7);
    await expect(page.locator("#preview-test")).not.toHaveAttribute("src");
    await escape();
    await action("leave").click();
    await expect(action("cancel")).toBeFocused();
    await action("close").click();
    await expect(frame).toHaveCount(0);
    await expect.poll(fullscreen).toBe(false);
    await expect.poll(() => guest("1")).toBeUndefined();
    await expect(page.locator("#preview-test")).toHaveAttribute("src","about:blank");
    await expect(page.locator("#app")).toHaveCSS("opacity","1");
    await expect(page.locator("#act-play")).toBeEnabled();
    await expect(page.locator("#act-play")).toBeFocused();
    await page.locator("#act-play").click();
    await expect(frame).toHaveAttribute("data-state","playing");
    expect(await guest("localStorage.getItem('saved')")).toBe("test");
    await app.evaluate(({BrowserWindow})=>{
      BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes("index.html")).close();
    });
    await expect(action("cancel")).toBeFocused();
    await page.keyboard.press("Escape");
    await action("resume").click();
    await expect(frame).toHaveAttribute("data-state","playing");
    // The isolated preload's hold timing is tested separately.
    await app.evaluate(({webContents})=>{
      const game=webContents.getAllWebContents().find(w=>w.getURL()==="https://poolsim.com/");
      game.ipc.emit("reveal-game-frame",{senderFrame:game.mainFrame},"pad");
    });
    await expect(action("resume")).toBeFocused();
    const press = await require("./controller-fixture").connectPad(page);
    await press(15);
    await press(15);
    await expect(action("leave")).toBeFocused();
    await press(0);
    await expect(action("cancel")).toBeFocused();
    await press(15);
    await press(0);
    await expect(frame).toHaveCount(0);
    await expect(page.locator("#act-play")).toBeFocused();
    await expect.poll(fullscreen).toBe(false);
    const detail = await page.evaluate(() => window.playbound.getGameDetail("poolsim"));
    expect(detail.pendingInstaller).toBe(false);
    expect(detail.installed).toBe(false);
    await open("librecorsa");
    await expect(page.locator("#act-install")).toHaveText("Install Game");
    await expect(page.locator("#act-play")).toHaveCount(0);
    await page.evaluate(async () => {
      const {api} = await import("./shared.js");
      await api.navigateTo("library", {section:"owned", force:true});
    });
    await page.locator("#pb-group").selectOption("saved",{force:true});
    const card=page.locator('#library-list [data-game="poolsim"]');
    await card.locator(".pb-face").click({timeout:6000});
    await expect(card.locator(".btn-lib-play")).toHaveText("Play Now");
    await expect(card.locator(".btn-lib-install")).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await app?.close();
    fs.rmSync(root, {recursive:true,force:true,maxRetries:4});
  }
});

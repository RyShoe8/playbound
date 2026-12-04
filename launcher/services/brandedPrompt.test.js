const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createBrandedPrompt, normalizeSpec, nativeOptions } = require("./brandedPrompt");
const { firstRunComponents, promptComponent, componentForRuntimeName } = require("./setupComponents");

test("normalizeSpec keeps showMessageBox semantics and styles the buttons", () => {
  const spec = normalizeSpec({
    type: "warning", message: "Uninstall X?", detail: "Gone.", buttons: ["Uninstall", "Cancel"],
    defaultId: 1, cancelId: 1, buttonStyles: ["danger"],
  });
  assert.equal(spec.title, "Uninstall X?");
  assert.equal(spec.body, "Gone.");
  assert.equal(spec.tone, "warning");
  assert.deepEqual(spec.buttons.map((b) => b.style), ["danger", "ghost"]);
  assert.equal(spec.cancelId, 1);
});

test("normalizeSpec drops non-https component links", () => {
  const spec = normalizeSpec({ message: "x", component: { name: "Evil", url: "file:///etc/passwd" } });
  assert.equal(spec.component.url, "");
});

test("native fallback still shows the official link", () => {
  const opts = { message: "Install NetBird?", component: promptComponent("netbird"), buttons: ["Install", "Cancel"] };
  const native = nativeOptions(opts, normalizeSpec(opts));
  assert.match(native.detail, /https:\/\/netbird\.io/);
});

test("first-run setup offers both programs on Windows and NetBird with an install guide on macOS", () => {
  assert.deepEqual(firstRunComponents("windows").map((c) => c.id), ["vigem", "netbird"]);
  const mac = firstRunComponents("macos");
  assert.deepEqual(mac.map((c) => c.id), ["netbird"]);
  assert.match(mac[0].installUrl, /^https:\/\/docs\.netbird\.io\//);
  assert.deepEqual(firstRunComponents("linux"), []);
  for (const c of firstRunComponents("windows")) assert.match(c.url, /^https:\/\//);
  assert.equal(componentForRuntimeName("SteamCMD").id, "steamcmd");
});

function fakeWindow() {
  const win = new EventEmitter();
  const contents = new EventEmitter();
  contents.sent = [];
  contents.isDestroyed = () => false;
  contents.isLoading = () => false;
  contents.send = (channel, payload) => contents.sent.push({ channel, payload });
  Object.assign(win, {
    webContents: contents, isDestroyed: () => false, isMinimized: () => false,
    restore() {}, show() {}, focus() {},
  });
  return win;
}

test("asks in the window and resolves with the renderer's answer", async () => {
  const handlers = {};
  const win = fakeWindow();
  const prompt = createBrandedPrompt({
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    dialog: { showMessageBox: () => { throw new Error("must not use native dialog"); } },
    getWindow: () => win,
  });
  const pending = prompt.ask({ message: "Q?", buttons: ["Yes", "No"], checkboxLabel: "Remember" });
  const { payload } = win.webContents.sent[0];
  assert.equal(payload.title, "Q?");
  // Another page cannot answer for the launcher window.
  assert.equal(handlers["branded-prompt-reply"]({ sender: {} }, payload.requestId, { response: 0 }), false);
  assert.equal(handlers["branded-prompt-reply"]({ sender: win.webContents }, payload.requestId, { response: 0, checkboxChecked: true }), true);
  assert.deepEqual(await pending, { response: 0, checkboxChecked: true });
});

test("closing the window answers with cancel", async () => {
  const win = fakeWindow();
  const prompt = createBrandedPrompt({ ipcMain: { handle() {} }, dialog: {}, getWindow: () => win });
  const pending = prompt.ask({ message: "Q?", buttons: ["Go", "Cancel"], cancelId: 1 });
  win.emit("closed");
  assert.equal((await pending).response, 1);
});

test("falls back to the native dialog when there is no window", async () => {
  let asked = null;
  const prompt = createBrandedPrompt({
    ipcMain: { handle() {} },
    dialog: { showMessageBox: async (opts) => { asked = opts; return { response: 0 }; } },
    getWindow: () => null,
  });
  assert.equal((await prompt.ask({ message: "Q?", buttons: ["OK"] })).response, 0);
  assert.equal(asked.message, "Q?");
});

// Run with Electron. Use a hidden, isolated window and no OS trace or game.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const electron = require("electron");
const {app, BrowserWindow} = electron;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pb-pulse-test-"));
app.setPath("userData", profile);
// Closing a mode's last window must not quit Electron before the next check.
app.on("window-all-closed", () => {});
app.on("quit", () => {
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium may still own a lock. */ }
});

let frame, finish, starts=0;
require("../services/sessionMetrics").startCapture = (_tool, _pid, send, ended) => {
  starts++;
  frame = send;
  let done = false;
  finish = problem => {
    if (done) return;
    done = true;
    ended(null, problem);
  };
  return () => finish();
};
const {createHud} = require("../services/pulseHud");
async function check(mode) {
  let ready;
  const loaded = new Promise(resolve => { ready = resolve; });
  let window, ignored;
  function HiddenHud(options) {
    window = new BrowserWindow(options);
    const ignore = window.setIgnoreMouseEvents.bind(window);
    window.setIgnoreMouseEvents = value => {
      ignored = value;
      ignore(value);
    };
    window.showInactive = ready;
    return window;
  }
  const results = [];
  const close = createHud({BrowserWindow: HiddenHud, screen: electron.screen}, "fixture", 123,
    {mode, corner:"bottom-left", contrast:true}, (result, problem) => results.push([result, problem]));
  await loaded;
  assert.equal(window.isVisible(), false);
  assert.equal(window.isFocusable(), false);
  assert.equal(ignored, true);
  assert.equal(window.isAlwaysOnTop(), true);
  const read = () => window.webContents.executeJavaScript(`({
    text: document.querySelector("strong").textContent,
    color: getComputedStyle(document.querySelector("strong")).color,
    background: getComputedStyle(document.querySelector("main")).backgroundColor,
    graph: !document.querySelector("canvas").hidden,
    details: document.querySelector("div").textContent,
    fits: document.body.scrollWidth <= innerWidth && document.body.scrollHeight <= innerHeight
  })`);
  frame({fps:null,graph:[null]});
  assert.equal((await read()).text, "Waiting…");
  frame({fps:60,graph:[null,16.7]});
  const state = await read();
  assert.equal(state.text, "60 FPS");
  assert.equal(state.graph, mode !== "fps");
  if (mode === "details") assert.match(state.details, /CPU .* · .*RAM \d+%/);
  else assert.equal(state.details, "");
  assert.equal(state.fits, true, mode+" overflow");
  const started = starts;
  const first = window.getBounds();
  close.update({mode:"fps", corner:"top-right", opacity:60, color:"gold"});
  const moved = window.getBounds();
  assert.ok(moved.x > first.x && moved.y < first.y);
  const compact = await read();
  assert.equal(compact.text,"60 FPS");
  assert.equal(compact.graph,false);
  assert.equal(compact.color,"rgb(255, 214, 117)");
  assert.equal(compact.background,"rgba(7, 20, 33, 0.6)");
  close.update({mode:"details", corner:"bottom-left", opacity:100, color:"white"});
  frame({fps:71,graph:[16.7,14.1]});
  let full = await read();
  // Chromium applies the native resize asynchronously.
  for (let i=0; !full.fits && i<30; i++) {
    await new Promise(resolve=>setTimeout(resolve,25));
    full = await read();
  }
  assert.ok(full.fits && full.graph,JSON.stringify({full,bounds:window.getBounds()}));
  assert.match(full.details,/RAM [0-9]+%/);
  assert.equal(full.color,"rgb(255, 255, 255)");
  assert.equal(starts,started);
  if (mode === "graph") finish("Tracing blocked");
  close();
  assert.deepEqual(results, [[null, mode === "graph" ? "Tracing blocked" : undefined]]);
  assert.equal(window.isDestroyed(), true);
}
setTimeout(() => { console.error("Pulse HUD timed out"); app.exit(1); }, 90000).unref();
app.whenReady().then(async () => {
  const modes = ["fps", "graph", "details"];
  const samples=[];
  for(let i=0;i<10;i++){
    await check(modes[i%3]);
    assert.equal(BrowserWindow.getAllWindows().length,0);
    const memory=await process.getProcessMemoryInfo();
    samples.push(Math.round(memory.private/1024));
  }
  assert.equal(starts,10);
  console.log("Ten sessions, one capture each. Electron main private MiB after close:",samples.join(", "));
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  console.log("Pulse HUD passed. All three modes fit, accept frames and close without focus.");
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });

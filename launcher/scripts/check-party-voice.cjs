// Run with the launcher Electron binary after npm run sync:ui. No account or live call required.
const electron = require("electron");
const { app, BrowserWindow } = electron;
const fs = require("node:fs");
const path = require("node:path");
const profile = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "pb-voice-test-"));
app.setPath("userData", profile);
app.on("quit", () => {
  try { fs.rmSync(profile, { recursive:true, force:true }); } catch { /* Chromium may still own a lock. */ }
});
const { createPartyVoice } = require("../services/main/voice/partyVoice");
const assert = require("node:assert/strict");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    const owner = new BrowserWindow({ width: 1080, height: 850, show: false });
    const calls = [];
    const voice = createPartyVoice(electron, async (endpoint, options) => {
      calls.push(endpoint);
      return { error: "Voice test stub" };
    });
    const party = "a".repeat(24);
    const original = owner.webContents.session;
    await voice.open(party, owner);
    assert.equal(BrowserWindow.getAllWindows().length, 1);
    assert.equal(owner.contentView.children.length, 1);
    const view = owner.contentView.children[0];
    assert.notEqual(view.webContents.session, original);
    for (let i = 0; i < 50; i++) {
      if (await view.webContents.executeJavaScript('!!document.getElementById("error")?.textContent')) break;
      await wait(100);
    }
    assert.ok(view.webContents.getURL().endsWith("/renderer/library-owned/voice/index.html"));
    const state = await view.webContents.executeJavaScript(
      '({text: document.getElementById("error").textContent,native:!!window.partyCall,node:!!window.require,main:!!window.playbound})',
    );

    assert.deepEqual(state, { text: "Voice test stub", native: true, node: false, main: false });
    assert.equal(calls.length, 1);
    await voice.open(party, owner);
    assert.equal(owner.contentView.children.length, 1);
    voice.reconcile(party);
    assert.equal(owner.contentView.children.length, 1);
    voice.reconcile(null);
    await wait(200);
    assert.equal(owner.contentView.children.length, 0);
    owner.destroy();
    console.log("Isolated call view passed.");
    app.exit(0);
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });

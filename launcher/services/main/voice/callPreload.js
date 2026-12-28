"use strict";
const { contextBridge, ipcRenderer } = require("electron");
const party = process.argv.find((value) => /^--playbound-party=[a-f0-9]{24}$/.test(value))?.split("=")[1];
// Only this local view has these bindings. The main process also checks the
// exact packaged file URL, current WebContents and top frame on every request.
if (
  process.isMainFrame &&
  party &&
  location.protocol === "file:" &&
  location.pathname.endsWith("/renderer/library-owned/voice/index.html")
) {
  contextBridge.exposeInMainWorld("partyCall", {
    party,
    request: (action, body) => ipcRenderer.invoke("party-call", action, body?.enabled),
    notify: (action) => ipcRenderer.send("party-view", action),
    onExpand: (callback) => ipcRenderer.on("party-expand", () => callback()),
  });
  if (process.platform === "win32")
    contextBridge.exposeInMainWorld("playBoundVoice", {
      configure: (action, value) => ipcRenderer.invoke("party-controls", action, value),
      listen: (callback) => ipcRenderer.on("party-button", (_event, kind) => callback(kind)),
    });
}

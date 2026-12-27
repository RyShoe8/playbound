"use strict";
const { contextBridge, ipcRenderer } = require("electron");
// No launcher API, keyboard data or access to arbitrary IPC from the hosted page.
if (
  process.isMainFrame &&
  location.origin === "https://browser.nucleas.app" &&
  location.pathname === "/media/"
) {
  contextBridge.exposeInMainWorld("playBoundVoice", {
    configure: (action, value) => ipcRenderer.invoke("party-controls", action, value),
    listen: (callback) => ipcRenderer.on("party-button", (_event, kind) => callback(kind)),
  });
}

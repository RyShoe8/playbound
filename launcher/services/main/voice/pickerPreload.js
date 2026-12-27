const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("voicePicker", {
  init: () => ipcRenderer.invoke("voice-picker:init"),
  choose: (value) => ipcRenderer.send("voice-picker:choose", value),
});

ipcRenderer.on("voice-picker:conflict", () => {
  document.getElementById("hint").textContent = "Already assigned. Try a different button.";
});

const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("voicePicker", {
  init: () => ipcRenderer.invoke("voice-picker:init"),
  choose: (value) => ipcRenderer.send("voice-picker:choose", value),
});

ipcRenderer.on("voice-picker:conflict", (_event, source) => {
  document.getElementById("hint").textContent = source === "center"
    ? "That button opens Control Center. Try another button."
    : "Already assigned. Try a different button.";
});

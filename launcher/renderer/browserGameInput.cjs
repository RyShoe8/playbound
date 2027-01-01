// Sandboxed isolated world. No context bridge, credentials or page commands.
// The guest has focus during play, so the launcher's normal poller is asleep.
const {ipcRenderer} = require("electron");
if (process.isMainFrame) {
  const args = process.argv || [];
  const button = args.includes("--pb-menu=8") ? 8 : 9;
  const delay = Number(args.find(arg => arg.startsWith("--pb-hold="))?.split("=")[1]) || 700;
  let dwell, timer, held, last, latched = true;
  const reveal = source => ipcRenderer.send("reveal-game-frame", source);
  function sample() {
    if (!document.hasFocus() || document.hidden) return stop();
    const now=performance.now();
    if(now-last>400)latched=true;
    last=now;
    const pad = Array.from(navigator.getGamepads()).find(p => p?.mapping === "standard" && p.connected!==false && p.buttons[button]?.pressed);
    if (!pad) { held = null; latched = false; return; }
    if (pad.index !== held?.index) held = {index:pad.index, at:performance.now()};
    if (!latched && performance.now() - held.at >= delay) {
      latched = true;
      reveal("pad");
    }
  }
  function stop() {
    clearInterval(timer);
    clearTimeout(dwell);
    timer = dwell = held = null;
    latched = true;
  }
  function watch() {
    stop();
    if (!args.includes("--pb-menu=0") && document.hasFocus() && !document.hidden && navigator.getGamepads &&
        Array.from(navigator.getGamepads()).some(p => p?.mapping === "standard" && p.connected!==false)) {
      sample();
      timer = setInterval(sample, 50);
    }
  }
  for (const event of ["focus", "gamepadconnected", "gamepaddisconnected", "DOMContentLoaded"])
    window.addEventListener(event, watch);
  window.addEventListener("blur", stop);
  document.addEventListener("visibilitychange", watch);
  window.addEventListener("pointermove", event => {
    if (!event.isTrusted) return;
    if (event.clientY > 5 || document.pointerLockElement) { clearTimeout(dwell); dwell = null; }
    else if (!dwell && event.movementY < 0) dwell = setTimeout(() => { dwell = null; reveal("edge"); }, 420);
  }, true);
  window.addEventListener("pointerdown", event => {
    if (event.isTrusted && event.pointerType === "touch" && event.clientY <= 24) reveal("edge");
  }, true);
}

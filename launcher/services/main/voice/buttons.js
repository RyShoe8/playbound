"use strict";
const { spawn } = require("../../crashDiagnostics");
const { createInterface } = require("node:readline");
const fs = require("node:fs");

const actions = ["talk", "mute", "deafen"];
const labels = {
  2: "Right mouse",
  4: "Middle mouse",
  5: "Mouse 4",
  6: "Mouse 5",
  8: "Backspace",
  9: "Tab",
  13: "Enter",
  19: "Pause",
  20: "Caps Lock",
  32: "Space",
  33: "Page Up",
  34: "Page Down",
  35: "End",
  36: "Home",
  37: "Left",
  38: "Up",
  39: "Right",
  40: "Down",
  45: "Insert",
  46: "Delete",
  106: "Num *",
  107: "Num +",
  109: "Num -",
  110: "Num .",
  111: "Num /",
  144: "Num Lock",
  145: "Scroll Lock",
  160: "Left Shift",
  161: "Right Shift",
  162: "Left Ctrl",
  163: "Right Ctrl",
  164: "Left Alt",
  165: "Right Alt",
  186: ";",
  187: "=",
  188: ",",
  189: "-",
  190: ".",
  191: "/",
  192: "\u0060",
  219: "[",
  220: "\\",
  221: "]",
  222: "'",
  226: "Intl \\",
};
for (let n = 48; n <= 90; n++) if (n <= 57 || n >= 65) labels[n] = String.fromCharCode(n);
for (let n = 0; n < 10; n++) labels[96 + n] = "Num " + n;
for (let n = 0; n < 24; n++) labels[112 + n] = "F" + (n + 1);
[
  "D-pad up",
  "D-pad down",
  "D-pad left",
  "D-pad right",
  "Start",
  "Back",
  "Left stick",
  "Right stick",
  "LB",
  "RB",
  null,
  null,
  "A",
  "B",
  "X",
  "Y",
  "LT",
  "RT",
].forEach((name, i) => {
  if (name) labels[256 + i] = "Pad " + name;
});

function preferences(raw = {}) {
  const result = {
    talk: 86,
    mute: 0,
    deafen: 0,
    enabled: raw?.enabled === true,
    sounds: raw?.sounds === true,
  };
  const used = new Set();
  for (const action of actions) {
    const code = raw?.[action];
    if (Number.isInteger(code) && labels[code] && !used.has(code)) result[action] = code;
    used.add(result[action]);
  }
  return result;
}
function conflictsWithCenter(settings, code) {
  return !!code && ((settings.enabled && settings.talk === code) || settings.mute === code || settings.deafen === code);
}
function describe(settings) {
  return {
    enabled: settings.enabled,
    sounds: settings.sounds,
    ...Object.fromEntries(actions.map((action) => [action, labels[settings[action]] || "Set button"])),
  };
}
function change(settings, action, code) {
  if (
    !actions.includes(action) ||
    !Number.isInteger(code) ||
    !(labels[code] || (code === 0 && action !== "talk"))
  )
    return null;
  if (code && actions.some((a) => a !== action && settings[a] === code)) return null;
  return { ...settings, [action]: code };
}

// Ignore buttons already down when the call starts or controls change. Require
// a release after a lock, sleep, device change or a delayed heartbeat.
function edges(send) {
  let previous = 7;
  return (mask) => {
    const pressed = mask & ~previous;
    if (previous & 1 && !(mask & 1)) send("release");
    if (pressed & 4) send("deafen");
    else if (pressed & 2) send("mute");
    else if (pressed & 1) send("talk");
    previous = mask;
  };
}
function reader(file, args, onValue, onFailure) {
  const child = spawn(file, args.map(String), { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  let stopped = false;
  const lines = createInterface({ input: child.stdout });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    lines.close();
    child.stdin.destroy();
    child.kill();
  };
  const failed = () => {
    if (!stopped) {
      stop();
      onFailure();
    }
  };
  lines.on("line", (line) => {
    if (!stopped && /^\d{1,3}$/.test(line)) onValue(Number(line));
  });
  child.once("error", failed);
  child.once("exit", failed);
  return stop;
}
function monitor(file, settings, send) {
  const args = [settings.enabled ? settings.talk : 0, settings.mute, settings.deafen];
  if (!args.some(Boolean)) return () => {};
  let last = Date.now(),
    timer;
  const handle = edges(send);
  const fail = () => {
    clearInterval(timer);
    send("unavailable");
  };
  const stop = reader(
    file,
    args,
    (mask) => {
      if (Date.now() - last > 1400 || mask > 7) {
        stop();
        fail();
        return;
      }
      last = Date.now();
      handle(mask);
    },
    fail,
  );
  timer = setInterval(() => {
    if (Date.now() - last > 1400) {
      stop();
      fail();
    }
  }, 350);
  return () => {
    clearInterval(timer);
    stop();
  };
}
function load(file) {
  try {
    return preferences(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return preferences();
  }
}
module.exports = { conflictsWithCenter, labels, actions, describe, change, preferences, reader, edges, monitor, load };

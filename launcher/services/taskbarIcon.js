"use strict";
const path = require("node:path").win32;
const fs = require("node:fs");

// Windows keeps its own copy of a pinned shortcut, even after NSIS replaces
// the Start menu link. Only migrate legacy icons belonging to this install.
function repairLegacyPin(shell, appData, exe, exists = fs.existsSync) {
  const pin = path.join(appData, "Microsoft/Internet Explorer/Quick Launch/User Pinned/TaskBar/PlayBound.lnk");
  const icons = path.join(path.dirname(exe), "resources/icons");
  const icon = path.join(icons, "playbound.ico");
  try {
    if (!exists(pin) || !exists(icon)) return false;
    const link = shell.readShortcutLink(pin);
    if (!link.icon || !link.target ||
        path.normalize(link.target).toLowerCase() !== path.normalize(exe).toLowerCase() ||
        path.dirname(path.normalize(link.icon)).toLowerCase() !== icons.toLowerCase() ||
        !/^playbound-\d+\.\d+\.\d+\.ico$/i.test(path.basename(link.icon))) return false;
    return shell.writeShortcutLink(pin, "update", {icon, iconIndex: 0});
  } catch {
    // An unreadable or locked shortcut must not prevent the launcher starting.
    return false;
  }
}

module.exports = { repairLegacyPin };

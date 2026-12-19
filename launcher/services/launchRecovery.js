"use strict";

// Local, bounded counters. Never upload paths, settings, or additional hardware data.
const WINDOW_MS = 24 * 60 * 60 * 1000;
const LIMIT = 100;
const QUALIFYING = new Set(["EARLY_EXIT", "JAVA_EARLY_EXIT"]);
const keyFor = ({ slug, editionSlug, version }) => JSON.stringify([slug, editionSlug || "official", version || "unknown"]);

function recordFailure(settings, identity, code, now = Date.now()) {
  const source = settings.launchRecovery;
  const key = keyFor(identity);
  const records = Object.fromEntries(Object.entries(source && typeof source === "object" ? source : {})
    .filter(([, r]) => r && Number.isFinite(r.at) && r.at <= now && now - r.at < WINDOW_MS)
    .sort((a, b) => b[1].at - a[1].at).slice(0, LIMIT));
  if (!QUALIFYING.has(code)) {
    delete records[key];
    settings.launchRecovery = records;
    return false;
  }
  const prior = records[key];
  if (!prior && Object.keys(records).length === LIMIT) delete records[Object.keys(records).at(-1)];
  const count = Math.min(2, (Number.isInteger(prior?.count) ? prior.count : 0) + 1);
  const offer = count >= 2 && !prior?.offered;
  records[key] = { count, at: now, offered: Boolean(prior?.offered || offer) };
  settings.launchRecovery = records;
  return offer;
}

function recordSuccess(settings, identity) {
  if (settings.launchRecovery && typeof settings.launchRecovery === "object") delete settings.launchRecovery[keyFor(identity)];
}

/** Reversible choices only. A failure is not evidence that a new DLL is safe. */
function recoveryPrompt({ title, message, graphicsEnabled, hasFolder, hasProfile }) {
  const actions = [];
  if (hasProfile) actions.push({ id:"restore-profile", label:"Restore previous launch settings" });
  if (graphicsEnabled) actions.push({ id: "disable-graphics", label: "Turn off graphics enhancement" });
  if (hasFolder) actions.push({ id: "open-folder", label: "Open game folder" });
  actions.push({ id: "cancel", label: "Not now" });
  return {
    actions,
    spec: {
      title: "Let's get you playing",
      eyebrow: "Launch help",
      message: `${title} has closed before it could start twice.`,
      detail: `${String(message || "The game could not start.").slice(0, 700)}\n\n${graphicsEnabled
        ? "Try turning off the optional graphics enhancement, then press Play again. This changes only this edition's PlayBound preference; your saves and game settings stay in place."
        : "Open the game folder and try its executable to see the game's own error. Check its required runtime or use your store's Verify files option before reinstalling. PlayBound will not change your settings or add an untested compatibility patch."}`,
      buttons: actions.map(action => action.label),
      cancelId: actions.length - 1,
      defaultId: actions.length - 1,
    },
  };
}

module.exports = { recordFailure, recordSuccess, recoveryPrompt, WINDOW_MS, LIMIT };

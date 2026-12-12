"use strict";

/**
 * Optional per-game tweaks the player can switch on: widescreen, a higher
 * frame-rate cap, and the like.
 *
 * The catalog lists them in `fixes.options`, each with the config rules to run
 * while it is on (`whenOn`) and, where a setting must be put back, the rules
 * that undo it (`whenOff`). They use the same config writers as every other
 * catalog fix, so a tweak is a settings edit the game itself supports. Nothing
 * is downloaded and no game binary or DLL is touched: that is what keeps these
 * clear of anti-cheat and of redistributing anyone's patch.
 *
 * Choices live in launcher settings under `launchOptions["<slug>:<edition|*>"]`.
 * An edition's choice wins over the game-wide one. `launchOptionsApplied`
 * remembers what was last applied per edition, so `whenOff` runs exactly once
 * after the player switches a tweak off.
 */

const catalogFixes = require("./launchFixes/catalogFixes");

const ID = /^[A-Za-z][A-Za-z0-9_]*$/;

/** The tweaks offered for this game, platform and edition. */
function optionsFor(fixes, { platform = process.platform, editionSlug = null } = {}) {
  const list = Array.isArray(fixes?.options) ? fixes.options : [];
  return list.filter((option) =>
    option && ID.test(String(option.id || "")) && Array.isArray(option.whenOn) && option.whenOn.length > 0 &&
    catalogFixes.applies(option, { platform, editionSlug }) &&
    option.whenOn.some((rule) => catalogFixes.applies(rule, { platform, editionSlug })));
}

function key(slug, editionSlug) {
  return `${slug}:${editionSlug || "*"}`;
}

/** Whether the player switched this tweak on, for this edition or the whole game. */
function isOn(settings, slug, editionSlug, id) {
  const all = settings?.launchOptions || {};
  const own = editionSlug ? all[key(slug, editionSlug)]?.[id] : undefined;
  return (own ?? all[key(slug, null)]?.[id]) === true;
}

function choose(settings, slug, editionSlug, id, on) {
  const all = { ...(settings.launchOptions || {}) };
  all[key(slug, editionSlug)] = { ...(all[key(slug, editionSlug)] || {}), [id]: Boolean(on) };
  return { ...settings, launchOptions: all };
}

/**
 * Runs the rules for each tweak before launch and returns the settings to
 * save. `run` is catalogFixes.runConfigs, taken as a parameter for tests.
 */
async function applyOptions({ fixes, slug, editionSlug, settings, ctx, run = catalogFixes.runConfigs }) {
  const options = optionsFor(fixes, { platform: ctx.platform, editionSlug });
  const appliedKey = key(slug, editionSlug);
  const applied = { ...(settings?.launchOptionsApplied?.[appliedKey] || {}) };
  for (const option of options) {
    if (isOn(settings, slug, editionSlug, option.id)) {
      await run({ configs: option.whenOn }, { ...ctx, slug, editionSlug });
      // A partially successful enable still needs its off rules later.
      applied[option.id] = true;
    } else if (applied[option.id]) {
      if (Array.isArray(option.whenOff)) {
        const result = await run({ configs: option.whenOff }, { ...ctx, slug, editionSlug });
        if (result?.ok === false) continue;
      }
      delete applied[option.id];
    }
  }
  const before = JSON.stringify(settings?.launchOptionsApplied?.[appliedKey] || {});
  if (JSON.stringify(applied) === before) return null;
  const all = { ...(settings?.launchOptionsApplied || {}) };
  if (Object.keys(applied).length) all[appliedKey] = applied;
  else delete all[appliedKey];
  return { ...settings, launchOptionsApplied: all };
}

/** What the game page shows: each tweak with its label, note and current state. */
function describe(fixes, settings, slug, editionSlug, platform = process.platform) {
  return optionsFor(fixes, { platform, editionSlug }).map((option) => ({
    id: option.id,
    label: String(option.label || option.id),
    description: String(option.description || ""),
    kind: option.kind || "other",
    onlineSafe: option.onlineSafe !== false,
    on: isOn(settings, slug, editionSlug, option.id),
  }));
}

module.exports = { optionsFor, isOn, choose, applyOptions, describe };

"use strict";

const { staticLaunchArgs } = require("./connectArgs");
const catalogFixes = require("./launchFixes/catalogFixes");
const { createVerifiedLaunchContext } = require("./verifiedLaunchRoot");

// Mirrors the ordinary Play argument sources. A missing catalog is unknown;
// an available catalog with no arguments explicitly follows Play's [] default.
// Resolved launch inputs take precedence only for prelaunch capture, never for
// later manual operations or assertions that must read current settings.
function verifiedSaveLaunch({ slug, editionSlug, info, entry, executable, platform, launchInputs }) {
  if (launchInputs) return createVerifiedLaunchContext({ ...launchInputs, gameSlug: slug, platform });
  if (!entry || !info || !executable) return null;
  const args = currentSaveLaunchArgs({ info, entry, editionSlug, platform });
  if (!args) return null;
  return createVerifiedLaunchContext({ executable, gameSlug: slug, args, platform });
}

function currentSaveLaunchArgs({ info, entry, editionSlug, platform }) {
  if (!info || !entry) return null;
  if ([info.launchArgs, entry.launchArgs, info.connectArgs, entry.connectArgs]
    .some(value => value != null && (!Array.isArray(value) || value.some(arg => typeof arg !== "string")))) return null;
  let args = [...(info.launchArgs ?? entry.launchArgs ?? [])].filter(arg => !/\{host\}|\{port\}/i.test(arg));
  args.push(...staticLaunchArgs(info.connectArgs ?? entry.connectArgs));
  args = catalogFixes.applyArgs(catalogFixes.mergeFixes(entry.fixes, info.editionFixes), args, { platform, editionSlug });
  return args;
}

module.exports = { verifiedSaveLaunch, currentSaveLaunchArgs };

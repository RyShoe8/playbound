"use strict";
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");

// Normalize checkout line endings just as the embedded service resources do.
function catalog() {
  const manifests = {};
  for (const name of ["windowsStrategy.json", "windowsJava.json", "windowsNative.json"]) {
    const data = readFileSync(path.join(__dirname, name), "utf8")
      .replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    manifests[name] = createHash("sha256").update(data).digest("hex");
  }
  const profiles = Object.entries(require("./gamePorts").catalog)
    .filter(([, game]) => game.windows).map(([key]) => key).sort();
  return { profiles, manifests };
}

function matchesCatalog(info) {
  if (info?.upgradeForge !== true || !Array.isArray(info.profiles)) return false;
  const expected = catalog();
  return JSON.stringify([...info.profiles].sort()) === JSON.stringify(expected.profiles)
    && Object.entries(expected.manifests).every(([name, hash]) => info.manifests?.[name] === hash);
}

// An older signed service can keep its existing rooms. Publishing a new one
// must also account for the exact set of reviewed owner-file imports.
function checkRelease(info) {
  if (!matchesCatalog(info)) throw Error("The service does not match the Windows hosting catalog.");
  const expected = Object.entries(require("./gamePorts").catalog)
    .filter(([,game]) => game.ownerFolder).map(([id]) => id).sort();
  const actual = info.ownerProfiles;
  if (!Array.isArray(actual) || !actual.every(id => typeof id === "string"))
    throw Error("The service did not provide its Windows import list.");
  const missing = expected.filter(id => !actual.includes(id));
  const extra = actual.filter(id => !expected.includes(id));
  if (missing.length || extra.length || new Set(actual).size !== actual.length)
    throw Error("Windows imports differ. Missing " + (missing.join(", ") || "none") +
      ". Unexpected " + (extra.join(", ") || "none") +
      (new Set(actual).size !== actual.length ? ". Duplicate import IDs." : "."));
  return { ...catalog(), ownerProfiles: expected, upgradeForge: true };
}

// Read metadata produced by the locally built service. This check never
// executes a supplied program, signs a binary or changes the release pin.
if (require.main === module) {
  const info = JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/,""));
  const checked = checkRelease(info);
  console.log("Windows hosting catalog matched " + checked.profiles.length +
    " installers and " + checked.ownerProfiles.length + " owner imports.");
}

module.exports = { catalog, matchesCatalog, checkRelease };

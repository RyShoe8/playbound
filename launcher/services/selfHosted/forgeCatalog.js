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

module.exports = { catalog, matchesCatalog };

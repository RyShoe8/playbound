"use strict";
const { execFileSync, spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { posix: path } = require("node:path");

function selectTests(changed, sources) {
  const tests = [...sources.keys()].filter(file => /\.test\.m?js$/.test(file));
  if (changed.includes("*")) return tests;
  const affected = new Set(changed);
  const consumers = new Map();
  const names = new Set(changed.map(file => path.basename(file)));
  for (const [file, source] of sources) {
    // Follow relative ESM and CommonJS imports, including dependencies shared by several suites.
    for (const [, spec] of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["'](\.[^"'\n]+)["']/g)) {
      const dependency = path.join(path.dirname(file), spec);
      for (const suffix of ["", ".js", ".mjs", ".json", "/index.js"]) {
        const target = dependency + suffix;
        if (!sources.has(target) && !affected.has(target)) continue;
        if (!consumers.has(target)) consumers.set(target, []);
        consumers.get(target).push(file);
      }
    }
  }
  for (const file of affected) {
    for (const consumer of consumers.get(file) || []) affected.add(consumer);
  }
  const selected = tests.filter(file => {
    if (affected.has(file)) return true;
    // Source-inspection and parity tests often read assets directly instead of importing them.
    for (const name of names) {
      if (sources.get(file).includes(name) || path.basename(file).startsWith(name.replace(/\.m?js$/, "") + ".")) return true;
    }
    return false;
  });
  // New files and assets without direct coverage still exercise key launcher contracts.
  return selected.length ? selected : tests.filter(file => /\/(catalogMerge|deepLinks|GameLauncher|security)\.test\.js$/.test(file));
}

if (require.main === module) {
  const files = execFileSync("git", ["ls-files", "-z", "--", "launcher"], { encoding: "utf8" }).split("\0");
  const sources = new Map();
  for (const file of files) {
    if (!/\.m?js$/.test(file) || /^launcher\/(tools|resources|renderer\/vendor)\//.test(file)) continue;
    sources.set(file, readFileSync(file, "utf8"));
  }
  const tests = selectTests(JSON.parse(process.env.CHANGED_FILES), sources);
  if (!tests.length) throw Error("No launcher checks selected");
  console.log("Running %d related launcher test files", tests.length);
  // Related tests invoke node directly, bypassing npm's pretest hook.
  execFileSync(process.execPath, ["launcher/scripts/sync-shared-ui.js"], { stdio: "inherit" });
  const result = spawnSync(process.execPath, ["--test", "--", ...tests.map(file => "./" + file.slice("launcher/".length))],
    { cwd: "launcher", stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

module.exports = { selectTests };

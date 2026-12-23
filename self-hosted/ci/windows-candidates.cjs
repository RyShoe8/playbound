"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const run = require("node:util").promisify(require("node:child_process").execFile);
const { ensurePackage } = require("../../launcher/services/selfHosted/nativePackage");
const native = require("../../launcher/services/selfHosted/windowsNative.json");
const strategy = require("../../launcher/services/selfHosted/windowsStrategy.json");
const java = require("../../launcher/services/selfHosted/windowsJava.json");
const launcher = require("../../launcher/services/selfHosted/windowsServers");
const candidates = native.filter(p => p.candidate);
const downloads = [...launcher.packages, ...launcher.components];
const profiles = [...native, ...strategy, ...java.games];

function packages(ids) {
  const files = new Map();
  function add(part) {
    // Match both the URL and digest, then use the launcher's filename. Some
    // content archives and runtimes have names unrelated to the game ID.
    const item = downloads.find(([, url, hash]) =>
      url === part.url && hash.toLowerCase() === part.sha256.toLowerCase());
    if (!item) throw Error("Missing launcher package for " + part.url);
    files.set(item[0], part);
  }
  for (const id of ids) {
    const p = profiles.find(p => p.slug === id);
    if (!p) throw Error("Unknown candidate " + id);
    if (strategy.includes(p)) {
      files.set(p.mod + ".zip", p);
    } else if (java.games.includes(p)) {
      // JavaBundle.Stage validates the shared JRE and both JARs together.
      for (const part of [java.runtime, ...java.games]) add(part);
    } else {
      for (const part of [p, p.content, p.xna, p.extractor, p.dotnet, ...(p.wheels ?? [])])
        if (part) add(part);
    }
  }
  return files;
}

async function stage(dir, ids, download = (url, tmp) =>
  run(process.platform === "win32" ? path.join(process.env.SystemRoot,"System32","curl.exe") : "curl",
    ["-q","-fsSL","--proto","=https","--max-time","900","--max-filesize","4294967296","-o",tmp,url])) {
  const files = packages(ids);
  await fs.mkdir(dir, {recursive:true});
  const errors = [];
  for (const [name,p] of files) {
    try {
      await ensurePackage(path.join(dir,name),p.sha256.toLowerCase(),tmp => {
        if (p.build && !p.url) throw Error("Place the verified build here. Build using " + p.build);
        return download(p.url,tmp);
      });
      console.log("Verified",name);
    } catch (err) { errors.push(name + " " + (err.stderr || err.message)); }
  }
  if (errors.length) throw Error(errors.join("\n"));
}

if (require.main === module) {
  const [mode,dir,...ids] = process.argv.slice(2);
  if (mode === "--list") {
    for (const p of profiles) console.log(p.slug,p.url ?? p.build,p.sha256);
  } else if (mode === "--stage" && dir && ids.length) {
    stage(dir,ids).catch(err => {console.error(err.message);process.exitCode=1;});
  } else throw Error("Use --list or --stage <pilot/game directory> <game IDs...>");
}
module.exports = { packages,stage,candidates,profiles };

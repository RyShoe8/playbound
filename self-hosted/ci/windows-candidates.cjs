"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const run = require("node:util").promisify(require("node:child_process").execFile);
const { ensurePackage } = require("../../launcher/services/selfHosted/nativePackage");
const candidates = require("../../launcher/services/selfHosted/windowsNative.json").filter(p => p.candidate);

function packages(ids) {
  const files = new Map();
  for (const id of ids) {
    const p = candidates.find(p => p.slug === id);
    if (!p) throw Error("Unknown candidate " + id);
    files.set(p.mod + (p.mod==="hurry-curry" ? ".exe" : p.extractor ? ".archive" : ".zip"), p);
    if(p.content)files.set(p.mod+"-data.zip",p.content);
    if (p.xna) files.set("terraria-xna.msi",p.xna);
    if (p.extractor) files.set("reader-" + p.extractor.sha256.slice(0,12) + ".msi", p.extractor);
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
    for (const p of candidates) console.log(p.slug,p.url ?? p.build,p.sha256);
  } else if (mode === "--stage" && dir && ids.length) {
    stage(dir,ids).catch(err => {console.error(err.message);process.exitCode=1;});
  } else throw Error("Use --list or --stage <pilot/game directory> <game IDs...>");
}
module.exports = { packages,stage,candidates };

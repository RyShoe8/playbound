"use strict";
const fs = require("node:fs");
const path = require("node:path");
const run = require("node:util").promisify(require("node:child_process").execFile);
const url = "https://lutris.net/games/starcraft/";
function applies(entry, platform = process.platform) {
  return platform === "linux" && entry?.slug === "starcraft" && entry.kind === "external" &&
    !entry.steamAppId && entry.urlLinux === url && (!entry.editionSlug || ["official","default","base"].includes(entry.editionSlug));
}

// https://lutris.net/games/install/37558/view uses the game directory as the Wine prefix.
// Battle.net alone isn't a game install. Never execute a command read from Lutris JSON.
function installed(rows, exe = null) {
  if (!Array.isArray(rows)) return null;
  const matches = [];
  for (const row of rows) {
    if (!["starcraft","starcraft-remastered"].includes(row?.slug) || row.runner !== "wine" ||
        !Number.isSafeInteger(row.id) || row.id <= 0 || typeof row.directory !== "string" ||
        !path.isAbsolute(row.directory) || row.directory.includes("\0")) continue;
    const root = path.join(row.directory, "drive_c", "Program Files (x86)");
    for (const arch of ["x86_64", "x86"]) {
      const file = path.join(root,"StarCraft",arch,"StarCraft.exe");
      if (exe && file !== exe) continue;
      if (![file, path.join(root,"Battle.net","Battle.net.exe")].every(f => {
        try { const s = fs.lstatSync(f); return s.isFile() && s.size > 0; } catch { return false; }
      })) continue;
      matches.push({id: row.id, exe:file, slug:row.slug});
      break;
    }
  }
  const original = matches.filter(m => m.slug === "starcraft");
  const candidates = original.length ? original : matches;
  return candidates.length === 1 ? candidates[0] : null;
}

async function discover(exe, exec = run, binary = ["/usr/bin/lutris","/usr/local/bin/lutris"].find(p => fs.existsSync(p))) {
  if (!binary) return null;
  try {
    const {stdout} = await exec(binary, ["--list-games","--installed","--json"], {timeout:10000,maxBuffer:8*1024*1024});
    const match = installed(JSON.parse(stdout), exe);
    return match && {...match,binary};
  } catch { return null; }
}

async function launch(exe, find = discover, spawn = require("node:child_process").spawn) {
  const match = exe && await find(exe);
  if (!match) throw new Error("Open Lutris and check the StarCraft installation. PlayBound could not match this copy to its Battle.net prefix.");
  await new Promise((resolve,reject) => {
    const child = spawn(match.binary, ["lutris:rungameid/" + match.id], {detached:true,stdio:"ignore"});
    child.once("error",reject);
    child.once("spawn",()=>{ child.unref(); resolve(); });
  });
}
module.exports = { applies, installed, discover, launch };

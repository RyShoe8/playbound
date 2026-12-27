"use strict";

const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { execFile } = require("child_process");

const HOST = "https://files.wesnoth.org/addons/1.18/";
const MARK = ".playbound-addon.json";
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id);

/** Where Wesnoth 1.18 looks for add-ons. */
function addonsDir({ platform = process.platform, home, documents, env = process.env }) {
  if (platform === "win32") return path.join(documents, "My Games", "Wesnoth1.18", "data", "add-ons");
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Wesnoth_1.18", "data", "add-ons");
  return path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "wesnoth", "1.18", "data", "add-ons");
}

function tar(args) {
  const exe = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
  return new Promise((resolve, reject) => execFile(exe, args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
    (error, stdout) => (error ? reject(error) : resolve(String(stdout)))));
}

/** Every entry has to stay inside the add-on's own folder. */
function safeListing(id, listing) {
  const names = listing.split(/\r?\n/).filter(Boolean).map((name) => name.replaceAll("\\", "/"));
  return names.length > 0 && names.every((name) => name.startsWith(id + "/") && !name.split("/").includes(".."));
}

/**
 * Puts a campaign's add-ons where Wesnoth finds them. A copy the player
 * installed inside Wesnoth is theirs and is left alone. A copy from here is
 * refreshed when its author has published a newer one.
 */
async function installAddons(ids, { dir, download, fetchImpl = fetch, run = tar }) {
  if (!Array.isArray(ids) || ids.length > 8 || !ids.every(validId)) throw Error("Unknown Wesnoth add-on.");
  await fsp.mkdir(dir, { recursive: true });
  const installed = [];
  for (const id of ids) {
    const target = path.join(dir, id);
    const mark = path.join(target, MARK);
    const exists = fs.existsSync(target);
    if (exists && !fs.existsSync(mark)) continue;
    const url = HOST + id + ".tar.bz2";
    const head = await fetchImpl(url, { method: "HEAD" }).catch(() => null);
    const stamp = head?.ok ? head.headers.get("last-modified") || "" : null;
    if (exists && (stamp === null || JSON.parse(await fsp.readFile(mark, "utf8").catch(() => "{}")).stamp === stamp)) continue;
    if (stamp === null) throw Error("Couldn’t reach the Wesnoth add-on server. Try again.");
    const work = await fsp.mkdtemp(path.join(dir, ".playbound-"));
    try {
      const archive = path.join(work, id + ".tar.bz2");
      await download(url, archive);
      if (!safeListing(id, await run(["-tf", archive]))) throw Error("The add-on " + id + " could not be checked.");
      await run(["-xf", archive, "-C", work]);
      const fresh = path.join(work, id);
      if (!fs.existsSync(path.join(fresh, "_main.cfg"))) throw Error("The add-on " + id + " is incomplete.");
      await fsp.writeFile(path.join(fresh, MARK), JSON.stringify({ stamp }));
      if (exists) await fsp.rename(target, path.join(work, "previous"));
      await fsp.rename(fresh, target);
      installed.push(id);
    } finally {
      await fsp.rm(work, { recursive: true, force: true });
    }
  }
  return installed;
}

module.exports = { installAddons, addonsDir, safeListing };

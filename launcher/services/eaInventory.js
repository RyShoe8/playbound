"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DOMParser } = require("@xmldom/xmldom");

function readEaInstall(dir) {
  try {
    if (typeof dir !== "string" || !path.isAbsolute(dir)) return null;
    const file = path.join(dir, "__Installer", "installerdata.xml");
    if (fs.statSync(file).size > 2 * 1024 * 1024) return null;
    const xml = fs.readFileSync(file, "utf8");
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return null;
    const doc = new DOMParser({ onError: () => { throw new Error("Invalid EA manifest"); } }).parseFromString(xml, "text/xml");
    if (doc.documentElement?.tagName !== "DiPManifest") return null;
    const ids = [...doc.getElementsByTagName("contentID")].map(node => node.textContent.trim()).filter(id => /^[a-z0-9._:-]{1,160}$/i.test(id));
    if (!ids.length) return null;
    const titles = [...doc.getElementsByTagName("gameTitle")];
    const title = (titles.find(node => /^en[_-]US$/i.test(node.getAttribute("locale"))) || titles[0])?.textContent.trim();
    if (!title) return null;
    const storeId = ids[0];
    return { slug: `custom-ea-${require("node:crypto").createHash("sha256").update(storeId).digest("hex").slice(0,24)}`, title, dir, store: "ea", storeId };
  } catch { return null; }
}

/** Read only the library setting, never account/session fields in these files. */
function eaLibraryRoots(env = process.env) {
  if (!env.LOCALAPPDATA) return [];
  const dir = path.join(env.LOCALAPPDATA, "Electronic Arts", "EA Desktop");
  const roots = [];
  let files;
  try { files = fs.readdirSync(dir); } catch { return roots; }
  for (const name of files.filter(name => /^user_.*\.ini$/i.test(name))) {
    try {
      const file = path.join(dir, name);
      if (fs.statSync(file).size > 2 * 1024 * 1024) continue;
      const value = /^user\.downloadinplacedir\s*=\s*(.+)$/mi.exec(fs.readFileSync(file, "utf8"))?.[1]?.trim().replace(/^"|"$/g, "");
      if (value && path.isAbsolute(value)) roots.push(value);
    } catch { /* Another user's unreadable settings cannot hide other libraries. */ }
  }
  return [...new Set(roots)];
}

function installedEaLaunchUrl(record) {
  if (record?.store !== "ea" || !/^[a-z0-9._:-]{1,160}$/i.test(record.storeId || "")) return null;
  if (!record.exe || !record.dir || !path.isAbsolute(record.exe) || !path.isAbsolute(record.dir)) return null;
  const relative = path.relative(record.dir, record.exe);
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return null;
  try { if (!fs.statSync(record.exe).isFile()) return null; } catch { return null; }
  return `origin2://game/launch?offerIds=${encodeURIComponent(record.storeId)}`;
}

module.exports = { readEaInstall, eaLibraryRoots, installedEaLaunchUrl };

"use strict";
// Google's Play Games PC handoff. Read a shortcut as evidence only. Neither
// its target nor its command line is ever executed by PlayBound.
const fs = require("node:fs/promises");
const path = require("node:path");
const uri = "googleplaygames://launch/?id=us.kr.baseballnine";
const store = "https://play.google.com/pc-store/games/details?id=us.kr.baseballnine";
function applies(slug, entry, platform = process.platform) {
  return platform === "win32" && slug === "baseball-9" && entry?.kind === "external" &&
    (!entry.editionSlug || entry.editionSlug === "official") &&
    [store,"https://play.google.com/store/apps/details?id=us.kr.baseballnine"].includes(entry.url);
}
function matches(value) {
  return typeof value === "string" && /^googleplaygames:\/\/launch\/\?id=us\.kr\.baseballnine(?:&(?:lid|pid)=\d+)*$/.test(value);
}
async function valid(file, shell) {
  try {
    if (!file || !path.isAbsolute(file) || !/\.(lnk|url)$/i.test(file)) return false;
    const stat=await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size>65536) return false;
    if (/\.lnk$/i.test(file)) {
      const {target,args}=shell.readShortcutLink(file);
      return matches(target) || matches(args) || (typeof args==="string" && args.startsWith('"') &&
        args.endsWith('"') && matches(args.slice(1,-1)));
    }
    const bytes=await fs.readFile(file);
    const data=bytes.toString(bytes.readUInt16LE(0)===0xfeff?"utf16le":"utf8").replace(/^\uFEFF/,"");
    const lines=data.split(/\r?\n/).map(s=>s.trim());
    const urls=lines.filter(line=>/^url=/i.test(line));
    return lines.includes("[InternetShortcut]") && urls.length===1 && matches(urls[0].slice(4));
  } catch {return false;}
}
async function discover(app,shell) {
  if (!app.getApplicationNameForProtocol(uri)) return null;
  const menu=path.join(app.getPath("appData"),"Microsoft","Windows","Start Menu","Programs");
  for (const dir of [app.getPath("desktop"),menu,path.join(menu,"Google Play Games")]) {
    const files=await fs.readdir(dir).catch(()=>[]);
    for (const name of files.filter(n=>/^baseball[ _-]*9\b.*\.(lnk|url)$/i.test(n)).slice(0,12)) {
      const file=path.join(dir,name);
      if(await valid(file,shell)) return file;
    }
  }
  return null;
}
module.exports={applies,discover,valid,uri,store};

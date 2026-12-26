const fs = require("node:fs/promises");
const path = require("node:path");

// Only offer the native engine's load command for an install whose save
// policy covers that exact format. The renderer never supplies a path/flag.
function supports(exe, filter) {
  return typeof exe === "string" && /^openmw(?:\.exe)?$/i.test(path.basename(exe)) &&
    filter?.files?.includes("**/*.omwsave");
}
async function choices(root, exe, filter) {
  if (!root || !supports(exe, filter)) return [];
  const result = [];
  async function read(dir, depth) {
    const children = await fs.readdir(dir, {withFileTypes:true});
    for (const file of children) {
      if (file.isSymbolicLink()) continue;
      const full = path.join(dir, file.name);
      if (file.isDirectory() && depth < 2) await read(full,depth+1);
      if (!file.isFile() || !/\.omwsave$/i.test(file.name)) continue;
      const stat = await fs.lstat(full);
      if (!stat.isFile() || !stat.size || stat.nlink !== 1) continue;
      const id = path.relative(root,full).split(path.sep).join("/");
      result.push({id, name:id.replace(/\.omwsave$/i,"").replaceAll("/"," · "), updated:stat.mtimeMs, full});
    }
  }
  try {
    if (!(await fs.lstat(root)).isDirectory()) return [];
    await read(root,0);
  } catch { return []; }
  return result.sort((a,b)=>b.updated-a.updated || a.id.localeCompare(b.id));
}
async function listPlayable(...args) {
  return (await choices(...args)).map(({id,name,updated})=>({id,name,updated}));
}
async function resumeArgs(root,exe,filter,id) {
  const file = (await choices(root,exe,filter)).find(row=>row.id===id);
  if (!file) throw Error("Save unavailable. Reopen Saves and choose a current file.");
  const realRoot = await fs.realpath(root);
  const realFile = await fs.realpath(file.full);
  if (realFile !== path.resolve(realRoot, file.id)) throw Error("The save location changed.");
  return ["--load-savegame", realFile];
}
module.exports = { listPlayable, resumeArgs };

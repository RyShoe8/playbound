import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const arkBinary = "ShooterGame/Binaries/Linux/ShooterGameServer";

// Unreal resolves its content relative to the actual executable. Keep the
// room binary and Saved tree private, and link assets from the read-only depot.
export async function prepareArkRoom(master, room) {
  await prepareUnrealRoom(master, room, "ShooterGame", "ShooterGameServer", ["Engine"]);
  // Older rooms linked the whole Engine tree. Replace only our known link.
  const engine = path.join(room, "Engine");
  const entry = await fs.lstat(engine).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (entry?.isSymbolicLink() && await fs.readlink(engine) === path.join(master, "Engine")) {
    await fs.unlink(engine);
  }
  await linkAssets(master, room, "Engine", ["Config"]);
  await linkAssets(master, room, "Engine/Config", ["Base.ini"]);
  // Some portable depots omit the zero-byte root of Unreal's config chain.
  // Missing Base.ini crashes ShooterGameServer before the map loads.
  const relative = "Engine/Config/Base.ini";
  const target = path.join(room, relative);
  const temporary = target + "." + randomUUID();
  try {
    const bytes = await fs.readFile(path.join(master, relative)).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return "";
    });
    await fs.writeFile(temporary, bytes, { flag:"wx", mode:0o600 });
    await fs.rename(temporary, target);
  } finally {
    await fs.rm(temporary, { force:true });
  }
}

export async function prepareUnrealRoom(master, room, project, executable, omitRoot = []) {
  for (const [folder, omit] of [
    ["", [project, "steamapps", ...omitRoot]],
    [project, ["Binaries", "Saved"]],
    [project + "/Binaries", ["Linux"]],
    [project + "/Binaries/Linux", [executable]],
  ]) {
    await linkAssets(master, room, folder, omit);
  }
  const saved = path.join(room, project + "/Saved");
  await fs.mkdir(saved, { recursive: true, mode: 0o700 });
  if (!(await fs.lstat(saved)).isDirectory()) throw new Error("Invalid room save directory");
  const relative = path.join(project, "Binaries/Linux", executable);
  const binary = path.join(room, relative);
  const temporary = binary + "." + randomUUID();
  try {
    await fs.copyFile(path.join(master, relative), temporary);
    await fs.rename(temporary, binary);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

async function linkAssets(master, room, folder, omit) {
  const target = path.join(room, folder);
  await fs.mkdir(target, { recursive: true, mode: 0o700 });
  if (!(await fs.lstat(target)).isDirectory()) throw new Error("Invalid room directory");
  for (const asset of await fs.readdir(path.join(master, folder))) {
    if (omit.includes(asset)) continue;
    const link = path.join(target, asset);
    const source = path.join(master, folder, asset);
    try { await fs.symlink(source, link); }
    catch (error) {
      if (error.code !== "EEXIST" || await fs.readlink(link) !== source) throw error;
    }
  }
}

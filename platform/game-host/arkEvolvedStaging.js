import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const arkBinary = "ShooterGame/Binaries/Linux/ShooterGameServer";

// Unreal resolves its content relative to the actual executable. Keep the
// room binary and Saved tree private, and link assets from the read-only depot.
export async function prepareArkRoom(master, room) {
  for (const [folder, omit] of [
    ["", ["ShooterGame", "steamapps"]],
    ["ShooterGame", ["Binaries", "Saved"]],
    ["ShooterGame/Binaries", ["Linux"]],
    ["ShooterGame/Binaries/Linux", ["ShooterGameServer"]],
  ]) {
    const target = path.join(room, folder);
    await fs.mkdir(target, { recursive: true, mode: 0o700 });
    if (!(await fs.lstat(target)).isDirectory()) throw new Error("Invalid ARK room directory");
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
  const saved = path.join(room, "ShooterGame/Saved");
  await fs.mkdir(saved, { recursive: true, mode: 0o700 });
  if (!(await fs.lstat(saved)).isDirectory()) throw new Error("Invalid ARK save directory");
  const binary = path.join(room, arkBinary);
  const temporary = binary + "." + randomUUID();
  try {
    await fs.copyFile(path.join(master, arkBinary), temporary);
    await fs.rename(temporary, binary);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

import fs from "node:fs";
import path from "node:path";

/**
 * Party saved worlds live in a `world-<SavedWorld id>` folder under one of
 * these roots (see recipes.js tes3mpRoomDir and dedicatedRecipes.js
 * serverDir). Paid servers keep their data elsewhere and are never touched.
 */
export function savedWorldRoots(hostHome) {
  return [
    path.join(hostHome, "tes3mp"),
    path.join(hostHome, "vintage-story-servers-rooms"),
  ];
}

export function validSavedWorldId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

/**
 * Delete every save folder for one saved world. Refuses while a live room is
 * using it. Returns how many folders were removed (0 when none existed).
 */
export function deleteSavedWorldFolders(id, { hostHome, rooms = [] }) {
  if (!validSavedWorldId(id)) throw new Error("Invalid saved world");
  if (rooms.some((room) => room?.saveKey === id)) {
    const error = new Error("This saved world is running in a room");
    error.code = "WORLD_IN_USE";
    throw error;
  }
  let removed = 0;
  for (const root of savedWorldRoots(hostHome)) {
    const dir = path.join(root, `world-${id}`);
    // Never follow a link out of the save root.
    let stat;
    try { stat = fs.lstatSync(dir); } catch { continue; }
    if (!stat.isDirectory()) continue;
    fs.rmSync(dir, { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

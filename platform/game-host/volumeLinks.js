import fs from "node:fs";
// Published volumes always use Linux paths, including during cross-platform tests.
import { posix as path } from "node:path";

const VOLUME = /^\/usr\/local\/libexec\/(playbound-isolated-[a-z0-9-]+)(?:\/|$)/;

/** The published volume a path belongs to, by name alone. */
export function volumeName(file) {
  return typeof file === "string" ? file.match(VOLUME)?.[1] ?? null : null;
}

/**
 * Some installations are only a link to the game's published volume, which may
 * be asleep. Reading anything through the link downloads the whole game and
 * blocks this process until it arrives. This reads the link itself instead.
 */
export function linkedVolume(root, slug, readlink = fs.readlinkSync) {
  try { return volumeName(path.resolve(root, readlink(path.join(root, slug)))); }
  catch { return null; }
}

/** The published volume a server binary runs from, directly or through its installation link. */
export function binaryVolume(file, root = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games", readlink = fs.readlinkSync) {
  const direct = volumeName(file);
  if (direct || typeof file !== "string" || !file.startsWith(root + path.sep)) return direct;
  return linkedVolume(root, file.slice(root.length + 1).split(path.sep)[0], readlink);
}

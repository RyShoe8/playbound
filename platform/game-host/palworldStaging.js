import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { prepareUnrealRoom } from "./arkEvolvedStaging.js";

export const palBinary = "Pal/Binaries/Linux/PalServer-Linux-Shipping";

async function password(dir) {
  const handle = await fs.open(path.join(dir, "admin-password"), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const st = await handle.stat();
    if (!st.isFile() || st.nlink !== 1 || (st.mode & 0o077) || st.size !== 48) throw new Error("Invalid private Palworld credential");
    const value = await handle.readFile("utf8");
    if (!/^[a-f0-9]{48}$/.test(value)) throw new Error("Invalid private Palworld credential");
    return value;
  } finally { await handle.close(); }
}

export async function preparePalworld(master, dir, port, slots, name) {
  await prepareUnrealRoom(master, dir, "Pal", "PalServer-Linux-Shipping", ["steam-home"]);
  const src = path.join(master, "linux64/steamclient.so");
  const dst = path.join(dir, "Pal/Binaries/Linux/steamclient.so");
  try { await fs.symlink(src, dst); }
  catch (error) { if (error.code !== "EEXIST" || await fs.readlink(dst) !== src) throw error; }
  try { await fs.writeFile(path.join(dir, "admin-password"), randomBytes(24).toString("hex"), { flag: "wx", mode: 0o600 }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  const config = path.join(dir, "Pal/Saved/Config/LinuxServer");
  for (const folder of [path.dirname(config), config]) {
    await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    if (!(await fs.lstat(folder)).isDirectory()) throw new Error("Invalid Palworld configuration directory");
  }
  const safeName = name.replace(/[^\p{L}\p{N} ._-]/gu, " ").trim().slice(0, 64) || "PlayBound";
  const options = [`ServerName="${safeName}"`, `ServerPlayerMaxNum=${slots}`, `AdminPassword="${await password(dir)}"`,
    "RESTAPIEnabled=True", `RESTAPIPort=${port + 1}`, "RCONEnabled=False", `PublicPort=${port}`];
  const temp = path.join(config, ".settings-" + randomUUID());
  try {
    await fs.writeFile(temp, "[/Script/Pal.PalGameWorldSettings]\nOptionSettings=(" + options.join(",") + ")\n", { mode: 0o600, flag: "wx" });
    await fs.rename(temp, path.join(config, "PalWorldSettings.ini"));
  } finally { await fs.rm(temp, { force: true }); }
}

async function api(room, action, body) {
  const auth = Buffer.from("admin:" + await password(room.cwd)).toString("base64");
  return fetch("http://127.0.0.1:" + (room.port + 1) + "/v1/api/" + action, {
    method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(2500),
    headers: { Authorization: "Basic " + auth, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function savePalworld(room) {
  const response = await api(room, "save", {});
  if (!response.ok) throw new Error("Palworld did not confirm its world save");
  await response.arrayBuffer();
}

export async function palworldOccupancy(room) {
  try {
    const response = await api(room, "players");
    if (!response.ok) return null;
    const value = await response.json();
    return Array.isArray(value.players) ? { players: value.players.length, maxPlayers: null, bots: 0 } : null;
  } catch { return null; }
}

export async function waitForPalworld(room, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (child.exitCode === null && !child.signalCode && Date.now() < deadline) {
    if (await palworldOccupancy(room)) return true;
    await delay(750);
  }
  return false;
}

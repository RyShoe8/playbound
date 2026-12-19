import { queryNativeConsole } from "./nativeConsoleQuery.js";
import {minecraftRules} from "./minecraftRules.js";
import fs from "node:fs";
import path from "node:path";

export function prepareBedrock(master, dir, port, name, slots, settings) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const entry of ["behavior_packs", "resource_packs", "data", "definitions", "profanity_filter.wlist"]) {
    const src = path.join(master, entry);
    const dst = path.join(dir, entry);
    fs.accessSync(src, fs.constants.R_OK);
    const existing = fs.lstatSync(dst, { throwIfNoEntry: false });
    if (!existing) fs.symlinkSync(src, dst);
    else if (!existing.isSymbolicLink() || fs.readlinkSync(dst) !== src) throw new Error("Unexpected Bedrock room asset");
  }
  for (const entry of ["allowlist.json", "permissions.json", "packetlimitconfig.json", "config"]) {
    const dst = path.join(dir, entry);
    if (!fs.existsSync(dst)) fs.cpSync(path.join(master, entry), dst, { recursive: true });
  }
  const safeName = String(name).replace(/[\r\n\x00-\x1f]/g, " ").trim().slice(0, 64);
  fs.writeFileSync(path.join(dir, "server.properties"), [
    "server-name=" + safeName, "level-name=PlayBound", "server-port=" + port, "server-udp-ports=" + port,
    "enable-lan-visibility=false", "online-mode=true", "allow-list=true", "max-players=" + slots, ...minecraftRules(dir,true,settings), "",
  ].join("\n"), { mode: 0o600 });
}

export function parseBedrockList(text) {
  const match = /^\[[^\]\r\n]+ INFO\] There are (\d+)\/(\d+) players online[.:]?\s*$/m.exec(text);
  if (!match) return null;
  const players = Number(match[1]), maxPlayers = Number(match[2]);
  return maxPlayers > 0 && players <= maxPlayers ? { players, maxPlayers, bots: 0 } : null;
}

export function bedrockConsoleCount(room) {
  return queryNativeConsole(room, "list\n", parseBedrockList);
}

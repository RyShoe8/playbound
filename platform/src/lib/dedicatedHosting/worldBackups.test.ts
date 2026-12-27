import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORLD_BACKUP_GAMES, backupRequiresStop, hasWorldBackups, hasWorldFileBrowser, isStoppedForRestore } from "./worldBackups";

describe("world-data backups", () => {
  it("lists exactly the games the host agent can back up", () => {
    const agent = readFileSync(join(process.cwd(), "game-host/dedicatedDataBackups.js"), "utf8");
    const block = agent.match(/const WORLD_SOURCES = \{([\s\S]*?)\n\};/)?.[1] ?? "";
    const onHost = [...block.matchAll(/^\s{2}"?([a-z0-9-]+)"?:/gm)].map((m) => m[1]).sort();
    expect([...WORLD_BACKUP_GAMES].sort()).toEqual(onHost);
  });

  it("offers backups only for games with world data", () => {
    expect(hasWorldBackups("rust")).toBe(true);
    expect(hasWorldFileBrowser("rust")).toBe(false);
    expect(hasWorldFileBrowser("valheim")).toBe(true);
    expect(hasWorldBackups("freeciv")).toBe(true);
    expect(hasWorldBackups("morrowind")).toBe(true);
    expect(hasWorldBackups("hurry-curry")).toBe(true);
    expect(hasWorldBackups("counter-strike-2")).toBe(false);
    expect(hasWorldBackups("constructor")).toBe(false);
  });

  it("enforces the same offline games as the host and stops private runtimes", () => {
    const agent = readFileSync(join(process.cwd(), "game-host/dedicatedDataBackups.js"), "utf8");
    const games = JSON.parse(agent.match(/const OFFLINE_BACKUP_GAMES = (\[.*?\]);/)?.[1] ?? "[]");
    expect(WORLD_BACKUP_GAMES.filter(game => backupRequiresStop(game)).sort()).toEqual(games.sort());
    expect(backupRequiresStop("factorio")).toBe(true);
    expect(backupRequiresStop("enshrouded")).toBe(true);
    expect(backupRequiresStop("project-zomboid")).toBe(false);
    expect(backupRequiresStop("project-zomboid", "project-zomboid")).toBe(true);
  });

  it("only allows a restore when the server is fully stopped", () => {
    expect(isStoppedForRestore({ desiredState: "stopped", runtimeState: "stopped", slotsHeld: false })).toBe(true);
    expect(isStoppedForRestore({ desiredState: "running", runtimeState: "stopped" })).toBe(false);
    expect(isStoppedForRestore({ desiredState: "stopped", runtimeState: "running" })).toBe(false);
    expect(isStoppedForRestore({ desiredState: "stopped", runtimeState: "pending" })).toBe(false);
    expect(isStoppedForRestore({ desiredState: "stopped", runtimeState: "stopped", slotsHeld: true })).toBe(false);
  });
});

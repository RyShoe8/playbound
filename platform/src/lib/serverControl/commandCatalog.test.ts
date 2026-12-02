import { describe, expect, it } from "vitest";
import { resolveServerCommand, serverCommandChoices } from "./commandCatalog";

describe("server command choices", () => {
  it("offers described actions for every live control channel", () => {
    for (const channel of ["rcon-quake2", "rcon-quake3", "rcon-darkplaces", "rcon-source", "console-rimworld"] as const) {
      const choices = serverCommandChoices(channel);
      expect(choices.length).toBeGreaterThan(2);
      expect(choices.every(choice => choice.description && choice.label)).toBe(true);
    }
  });

  it("builds an operator command only from a declared choice", () => {
    expect(resolveServerCommand("rcon-quake2", "say", "Players, map changes in five minutes")).toBe("say Players, map changes in five minutes");
    expect(resolveServerCommand("console-rimworld", "backup", "ignored")).toBe("backup");
    expect(() => resolveServerCommand("rcon-quake2", "quit", "")).toThrow();
    expect(() => resolveServerCommand("rcon-source", "say", "Hi; quit")).toThrow();
    expect(() => resolveServerCommand("rcon-quake2", "dumpuser", "not a number")).toThrow();
  });

  it("offers game-specific actions only to the matching engine and profile", () => {
    const profiles = [
      ["rcon-quake2", "quake-ii-original", "ip-bans"],
      ["rcon-quake3", "wolfenstein-enemy-territory", "warmup"],
      ["rcon-quake3", "openarena", "bot-minplayers"],
      ["rcon-darkplaces", "xonotic", "teamstatus"],
      ["rcon-source", "team-fortress-2", "scramble"],
      ["rcon-source", "counter-strike-2", "pause-match"],
      ["rcon-source", "counter-strike-source", "round-time"],
    ] as const;
    for (const [channel, profile, id] of profiles) {
      const choices = serverCommandChoices(channel, profile);
      expect(choices.some(choice => choice.id === id)).toBe(true);
      expect(new Set(choices.map(choice => choice.id)).size).toBe(choices.length);
      expect(choices.every(choice => choice.description.length > 20)).toBe(true);
    }
    expect(serverCommandChoices("rcon-source", "open-fortress").some(choice => choice.id === "scramble")).toBe(false);
    expect(serverCommandChoices("rcon-quake3", "openarena").some(choice => choice.id === "warmup")).toBe(false);
    expect(serverCommandChoices("rcon-source", "quake-ii-original").some(choice => choice.id === "ip-bans")).toBe(false);
    expect(serverCommandChoices("rcon-source", "counter-strike-2").some(choice => choice.id === "version" || choice.id === "stats")).toBe(false);
    expect(serverCommandChoices("rcon-darkplaces", "xonotic").find(choice => choice.id === "ban-list")?.command).toBe("sv_cmd banlist");
    expect(serverCommandChoices("rcon-darkplaces", "xonotic").some(choice => choice.id === "sv_status")).toBe(false);
    expect(() => resolveServerCommand("rcon-source", "pause-match", "", "team-fortress-2")).toThrow();
    expect(resolveServerCommand("rcon-source", "pause-match", "", "counter-strike-2")).toBe("mp_pause_match");
    expect(resolveServerCommand("rcon-quake3", "ref-putallies", "9", "wolfenstein-enemy-territory")).toBe("ref putallies 9");
    expect(() => resolveServerCommand("rcon-quake3", "ref-putallies", "Jacky", "wolfenstein-enemy-territory")).toThrow();
    expect(resolveServerCommand("rcon-darkplaces", "mute-player", "2", "xonotic")).toBe("sv_cmd mute 2");
    expect(() => resolveServerCommand("rcon-darkplaces", "mute-player", "2; quit", "xonotic")).toThrow();
  });

  it("keeps RimWorld lifecycle and world reset commands out of the picker", () => {
    const ids = serverCommandChoices("console-rimworld").map(choice => choice.id);
    expect(ids).toContain("whitelist");
    expect(ids).toContain("site-rewards");
    for (const id of ["quit", "forcequit", "resetworld", "resetplayer", "portforward"]) expect(ids).not.toContain(id);
  });
});

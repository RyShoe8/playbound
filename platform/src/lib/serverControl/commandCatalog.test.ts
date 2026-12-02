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
});

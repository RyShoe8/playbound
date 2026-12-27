import { it, expect } from "vitest";
import { workerRuntimeFor } from "./privateRuntimes";
import { resolveServerCommand, serverCommandChoices } from "../serverControl/commandCatalog";
import { consoleCommandProblem } from "../serverControl/rcon";

it("never changes the default rental path and matches only supported, opted-in profiles", () => {
  expect(workerRuntimeFor("valheim:base", "")).toBeNull();
  expect(workerRuntimeFor("valheim:base", "rust, valheim")).toBe("valheim");
  expect(workerRuntimeFor("counter-strike-2:base", "counter-strike-2")).toBeNull();
  expect(workerRuntimeFor("minecraft:base", "minecraft-java")).toBeNull();
  expect(workerRuntimeFor("minecraft:java", "minecraft-java")).toBe("minecraft-java");
  expect(workerRuntimeFor("minecraft:bedrock", "minecraft-java")).toBeNull();
});

it("offers only the two commands accepted by the isolated Factorio relay", () => {
  const channel = "console-factorio";
  const choices = serverCommandChoices(channel);
  expect(choices.map(c => resolveServerCommand(channel, c.id, ""))).toEqual(["/players online", "/server-save"]);
  for (const choice of choices) expect(consoleCommandProblem(choice.command, channel)).toBeNull();
  expect(consoleCommandProblem("/ban someone", channel)).toBeTruthy();
  expect(consoleCommandProblem("/server-save extra", channel)).toBeTruthy();
});

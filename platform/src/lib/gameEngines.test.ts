import { expect, it } from "vitest";
import { gameEngine } from "./gameEngines";

it("uses the catalog engine before a built-in value and respects a cleared field", () => {
  expect(gameEngine("openra", "  Updated engine  ")).toBe("Updated engine");
  expect(gameEngine("openra", "")).toBeUndefined();
  expect(gameEngine("missing")).toBeUndefined();
});

it("identifies engines for games using a shared engine or a source port", () => {
  expect(gameEngine("openhv")).toBe("OpenRA");
  expect(gameEngine("star-wars-jedi-knight-ii")).toBe("id Tech 3");
  expect(gameEngine("marathon-2")).toBe("Aleph One");
});

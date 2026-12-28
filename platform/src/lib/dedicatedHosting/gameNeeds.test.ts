import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { machineGames } from "./hostGames.js";
import { allNeeds, gameNeeds, testedLine, testedOn } from "./gameNeeds.js";

it("only calls a game tested where its real server has run", () => {
  expect(testedOn("luanti", "ubuntu")).toBe("tested");
  expect(testedOn("valheim", "ubuntu")).toBe("unconfirmed");
  expect(testedOn("valheim", "windows")).toBe("tested");
  expect(testedOn("firestorm", "ubuntu")).toBe("tested");
  for (const id of ["ark-survival-evolved", "7-days-to-die", "battlefield-1943:reborn", "re-volt-rvgl:rvgl-online", "goldeneye-source"])
    expect(testedOn(id, "windows"), id).toBe("unconfirmed");
  expect(testedOn("counter-strike-2", "windows")).toBeNull();
  expect(testedOn("no-such-game", "ubuntu")).toBeNull();
  // The record of December 22, 2026: 39 that Forge installs, 18 from Steam, Renegade X and Firestorm.
  expect(Object.keys(machineGames).filter((id) => testedOn(id, "windows") === "tested")).toHaveLength(59);
  expect(testedLine("valheim", "ubuntu")).toContain("Not confirmed on Ubuntu");
});

it("lists what every game needs", () => {
  const rows = allNeeds();
  expect(rows).toHaveLength(Object.keys(machineGames).length);
  expect(gameNeeds("valheim")).toMatchObject({ memoryGB: 4, players: 10 });
  expect(gameNeeds("unturned").extra).toContain("Steam game server token");
  expect(gameNeeds("trackmania").title).toBeTruthy();
  for (const row of rows) expect(row.players).toBeGreaterThan(0);
});

it("is the same in the launcher", () => {
  const read = (path: string) => readFileSync(path, "utf8").replaceAll("\r", "");
  for (const name of ["gameNeeds.js", "machinePanel.js"])
    expect(read("../launcher/renderer/views/" + name)).toBe(read("src/lib/dedicatedHosting/" + name));
});

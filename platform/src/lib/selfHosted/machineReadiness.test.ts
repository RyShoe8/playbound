import { expect, it } from "vitest";
import { machineReadiness, machineSetup } from "./machineReadiness";
import builds from "./machineBuilds.json";
import { machineGames } from "../dedicatedHosting/hostGames";

const describe = (key: string) => ({
  recipe: key.split(":")[0], published: true, verified: true, reason: "Ready",
});

it("distinguishes direct Ubuntu installers from owner imports for the last five packages", () => {
  for (const id of ["trackmania", "triplea"] as const) {
    expect(machineSetup(machineGames[id]).ubuntu).toBe("Installer");
  }
  for (const id of ["arma-3", "goldeneye-source", "team-fortress-2:open-fortress"] as const) {
    expect(machineSetup(machineGames[id]).ubuntu).toBe("Owner files");
  }
});

it("keeps exact editions and does not transfer Arena startup evidence to machines", () => {
  const {rows} = machineReadiness(describe);
  expect(rows).toHaveLength(Object.keys(machineGames).length);
  expect(rows.find(r=>r.key==="luanti:base")).toMatchObject({
    arena:"Startup verified", ubuntu:"Installer", windows:"Installer",
    tests:["untested","untested","untested"],
  });
  expect(rows.find(r=>r.key==="battlefield-1943:reborn")).toMatchObject({
    mapped:false, arena:"Check mapping", recipe:"battlefield-1943-reborn", ubuntu:"Owner files", windows:"Owner files",
  });
  expect(rows.some(r=>r.key==="battlefield-1943:base")).toBe(false);
  expect(rows.find(r=>r.key==="aneurism-iv:base")?.ubuntu).toBe("Installer");
  for(const slug of ["flightgear","battle-for-wesnoth","hedgewars","bzflag","0ad","xonotic","terraria"]){
    expect(rows.find(r=>r.key===slug+":base")).toMatchObject({
      windows:"Installer", tests:["untested","untested","untested"],
    });
  }
  for (const row of rows) {
    if (row.windows === "Unavailable") expect(row.windowsCheck).toBeTruthy();
    else expect(row.windowsCheck).toBeUndefined();
    if ("ownerFolder" in machineGames[row.id as keyof typeof machineGames]) {
      expect(row.windows).toBe((builds.windowsImports as string[]).includes(row.id) ? "Owner files" : "Release required");
    }
  }
  expect(rows.filter(r=>r.ubuntu==="Prepared host").every(r=>r.tests[0]===null)).toBe(true);
});

it("qualifies each image independently and invalidates evidence when the agent changes", () => {
  const run = {run:"123",date:"2026-01-01",digest:builds.windows};
  const data = machineReadiness(describe,{
    "ubuntu-24.04":{...run,digest:builds.ubuntu,results:{luanti:"failed"}},
    "windows-2022":{...run,results:{luanti:"passed"}},
    "windows-2025":{...run,digest:"old",results:{luanti:"passed"}},
  });
  expect(data.rows.find(r=>r.key==="luanti:base")?.tests).toEqual(["failed","passed","stale"]);
  expect(data.rows.find(r=>r.key==="openarena:base")?.tests).toEqual(["untested","untested","stale"]);
});

it("matches each reviewed edition to the persisted host ID without claiming another edition", () => {
  const { rows } = machineReadiness(describe);
  for (const [id, option] of [
    ["morrowind", "morrowind:tes3mp"],
    ["deus-ex-goty-edition:hx-coop", "deus-ex-goty-edition:playbound-hx-coop"],
    ["medal-of-honor-allied-assault", "medal-of-honor-allied-assault:openmohaa"],
    ["arma-cold-war-assault-remastered:csla-ii", "arma-cold-war-assault-remastered:csla-ii"],
    ["arma-cold-war-assault-remastered:fdfmod", "arma-cold-war-assault-remastered:fdfmod"],
    ["soldier-of-fortune-platinum-edition:openmerc", "soldier-of-fortune-platinum-edition:openmerc"],
  ]) {
    expect(rows.filter(row => row.key === option)).toMatchObject([{ id, mapped: true }]);
  }
  expect(new Set(rows.map(row=>row.key)).size).toBe(rows.length);
  expect(rows.some(row=>row.key === "morrowind:openmw")).toBe(false);
});

import { expect, it } from "vitest";
import { machineReadiness } from "./machineReadiness";
import builds from "./machineBuilds.json";
import { machineGames } from "../dedicatedHosting/hostGames";

const describe = (key: string) => ({
  recipe: key.split(":")[0], published: true, verified: true, reason: "Ready",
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
  expect(rows.find(r=>r.key==="aneurism-iv:base")?.ubuntu).toBe("No public port");
  for(const slug of ["flightgear","battle-for-wesnoth","hedgewars","bzflag","0ad","xonotic","terraria"]){
    expect(rows.find(r=>r.key===slug+":base")).toMatchObject({
      windows:"Installer", tests:["untested","untested","untested"],
    });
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

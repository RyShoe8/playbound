import {expect,it} from "vitest";
import {adminCapabilities} from "./adminCapabilities";

function row(slug:string,edition:string|null=null,recipe=slug){
  return adminCapabilities({
    slug,key:slug+":"+(edition||"base"),name:edition||"Base game",title:slug,recipe,edition,reason:"VPS check unavailable",
    version:null,ready:false,verified:false,occupancy:null,testedAt:null,eligible:false,published:false,eventHosting:false,archived:false
  });
}

it("separates a live roster from a verified final result",()=>{
  const et=row("wolfenstein-enemy-territory","et-legacy");
  expect(et.reads).toContain("Live points");
  expect(et.reads).not.toContain("Map winner");
  expect(et.pilot?.reads).toContain("Map winner");
  expect(et.pilot?.maps).toHaveLength(5);
  expect(et.verified).toBe(false);
  expect(et.actions).toContain("Kick player");
  const source=row("counter-strike-2");
  expect(source.pilot).toBeNull();
  expect(source.reads).not.toContain("Live points");
  expect(source.commands.length).toBeGreaterThan(0);
  expect(row("openra").pilot?.maps).toHaveLength(5);
  expect(row("openra","combined-arms").pilot).toBeNull();
});
it("does not advertise private data, fabricated controls, or inaccessible world files",()=>{
  const unknown=row("no-such-profile");
  expect(unknown.queryUnknown).toBe(true);
  expect(unknown.reads).toEqual([]);
  expect(unknown.commands).toEqual([]);
  expect(unknown.controls).toEqual([]);
  expect(unknown.actions).not.toContain("Console");
  expect(row("rust").actions).not.toContain("World files");
  expect(row("terraria").world).toContain("Saved map positions");
  expect(row("wolfenstein-enemy-territory").controls.every(c=>!("default" in c))).toBe(true);
});

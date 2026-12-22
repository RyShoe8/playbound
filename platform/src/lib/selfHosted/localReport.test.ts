import {expect,it} from "vitest";
import {parseReports, readReports, requirement} from "./localReport";
import catalog from "./preparedCatalog.json";

const barotrauma={game:"barotrauma",app:1026340,buildId:"1234567"};
const unturned={game:"unturned",app:1110390,failure:"download failed"};
const host={key:"quake-ii-enhanced:original",state:"awaiting approval"};
const mohaa={id:"medal-of-honor-allied-assault",directory:"openmohaa",app:null,publisherBuild:"0.82.1",
  method:"archive",checked:false,status:"Missing or invalid game data: main/Pak0.pk3"};
const report=(...rows:unknown[])=>JSON.stringify(rows);

it("keeps desktop downloads separate from host qualification and reports individual failures",()=>{
  const {kind,entries}=parseReports([report(barotrauma),report(unturned)]);
  expect(kind).toBe("Desktop");
  expect(entries.get("barotrauma")).toMatchObject({label:"Build 1234567",blocked:false});
  expect(entries.get("unturned")?.blocked).toBe(true);
  expect(requirement("barotrauma")?.app).toBe(barotrauma.app);
});

it("maps every local profile and keeps the edition separate from the base game",()=>{
  const rows=Object.keys(catalog).map(key=>key===host.key?host:{key,state:"not configured"});
  const {entries,kind}=parseReports([JSON.stringify(rows)]);
  expect(kind).toBe("Host");
  expect(entries.size).toBe(33);
  expect(entries.get(host.key)?.label).toBe("awaiting approval");
  expect(entries.has("quake-ii-enhanced")).toBe(false);
  expect(parseReports([report({...host,state:"ready"})]).entries.get(host.key)?.label).toBe("Locally ready");
});

it("uses only trusted labels for companion files and excludes raw logs or paths",()=>{
  const {entries}=parseReports([report(mohaa)]);
  expect(entries.get(mohaa.id)?.next).toContain("main/Pak0.pk3");
  const untrusted=parseReports([report({...mohaa,status:"private path",token:"secret"})]);
  expect(JSON.stringify([...untrusted.entries])).not.toMatch(/private path|secret/);
});

it("rejects ambiguous or stale batches as a unit",()=>{
  for(const value of [[],[report()],[report(host),report(barotrauma)],[report(unturned),report(unturned)],
    [report({...barotrauma,app:1110390})],[report({...barotrauma,buildId:"123x"})],
    [report({...barotrauma,failure:"download failed"})],[report({...host,state:"passed"})],
    [report({...host,key:"constructor"})],[report({...host,game:"unturned"})],
    [report({...mohaa,publisherBuild:"old"})],[report({...mohaa,directory:"wrong"})]]) {
    expect(()=>parseReports(value)).toThrow();
  }
});

it("limits input before reading files and does not expose parse errors",async()=>{
  await expect(readReports([{size:524289} as File])).rejects.toThrow("512 KB");
  await expect(readReports([{size:12,text:async()=>"private log"} as File])).rejects.toThrow(/^Use matching/);
});

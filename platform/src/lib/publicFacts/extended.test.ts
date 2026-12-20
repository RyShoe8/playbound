import { expect, it, vi } from "vitest";
import { contextKey, reasonForReview, incompatibleRules, type Subject } from "./context";
import { commandSchema, checkEvidence, previewImport, type PublicEvidence } from "./evidence";
import { hardwareFacts, releaseSummary } from "./details";
import { releaseVersion, observeRelease } from "./releases";
import { discoveryReport } from "./discovery";
import { platformFacts, technicalFacts } from "./index";
import type { CatalogModPublic } from "@/lib/mods";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";

const update = vi.hoisted(() => vi.fn());
vi.mock("@/lib/models/ReleaseObservation", () => ({ default: { updateOne: update }}));
const now = new Date("2026-05-03");
const note: PublicEvidence = {
  scope: {game:"example",entity:"game",target:"example",topic:"release",platform:"Windows"},
  version:"2",observed:"2026-05-01",expires:"2026-06-01",published:now.toISOString(),
  source:"https://example.org/reference",sourceLabel:"Manual",answer:"Current release",details:[],
  limitations:"Windows build",kind:"documented",guide:false,archive:{name:"win.zip",sha256:"a".repeat(64)},
};
const game = {slug:"example",platforms:["Windows","Linux"],launcherInstall:{ enabled:true, detectedVersion:"2",
  versionLabel:"2",fileName:"win.zip",needsDotNetMajor:8 }} as Game;
const addon = (slug: string) => ({slug,baseGameSlug:"example",detectedVersion:"3",platforms:["Windows"]}) as CatalogModPublic;
const rule: PublicEvidence = {...note, scope:{...note.scope,entity:"mod",target:"a",topic:"dependencies"},
  archive:undefined,requires:["b"],conflicts:["c"],baseVersion:"2",version:"3"};
it("records changes only in enabled families and without status notes", async () => {
  vi.stubEnv("PLAYBOUND_RELEASE_TRACKING","");
  try {
    const result = { status:"updated", detectedVersion:"2.1", note:"internal" };
    await observeRelease(note.scope,result);
    expect(update).not.toHaveBeenCalled();
    vi.stubEnv("PLAYBOUND_RELEASE_TRACKING","example");
    await observeRelease(note.scope,result);
    expect(update.mock.calls[0][0]._id).toBe("example:game:example");
    expect(JSON.stringify(update.mock.calls)).not.toContain("internal");
    expect(releaseVersion({...result,status:"broken"})).toBeUndefined();
    expect(releaseVersion({...result,detectedVersion:"https://example.org/1"})).toBeUndefined();
  } finally { vi.unstubAllEnvs(); }
});
it("limits file checks to an exact platform, filename and build", () => {
  expect(reasonForReview(note,{game})).toBeUndefined();
  expect(reasonForReview({...note,version:"1"},{game})).toMatch(/Build/);
  expect(reasonForReview({...note,archive:{...note.archive!,name:"other.zip"}},{game})).toMatch(/Archive/);
  expect(() => checkEvidence({...note.scope,platform:"All"},note,now)).toThrow();
  expect(() => checkEvidence(note.scope,{...note,kind:"reported"},now)).toThrow();
  const releases = ["2026-03-01","2026-03-03","2026-03-05"].map((date,i) => ({version:String(i),date,source:note.source}));
  expect(releaseSummary({...note,releases}).cadence).toContain("2.0 days");
  expect(() => checkEvidence(note.scope,{...note,releases:[...releases,releases[0]]},now)).toThrow();
});
it("previews only validated new drafts and rejects attempts to import approvals", () => {
  const {scope, published, ...input} = note;
  const draft = {scope,action:"submit",revision:0,input};
  expect(previewImport(draft,now).input.answer).toBe(note.answer);
  expect(() => previewImport({...draft,action:"approve"},now)).toThrow();
  expect(() => previewImport({...draft,revision:1},now)).toThrow();
  expect(commandSchema.safeParse({...draft,input:{...input,published}}).success).toBe(false);
});
it("invalidates incompatible dependencies, recipe changes, cycles and conflicts", () => {
  const subject: Subject = {game,mod:addon("a"),related:[addon("b"),addon("c")]};
  const key = contextKey(rule,subject);
  expect(reasonForReview(rule,subject,key)).toBeUndefined();
  expect(reasonForReview(rule,{...subject,related:[addon("c")]})).toMatch(/Related/);
  expect(reasonForReview(rule,{...subject,related:[addon("c"),{...addon("b"),detectedVersion:"4"}]},key)).toMatch(/changed/);
  expect(reasonForReview(rule,{...subject,game:{...game,launcherInstall:{...game.launcherInstall!,url:"changed"}}},key)).toMatch(/changed/);
  expect(reasonForReview({...rule,baseVersion:"1"},subject)).toMatch(/Base/);
  expect(() => checkEvidence(rule.scope,{...rule,requires:["a"]},now)).toThrow();
  const other = {...rule,scope:{...rule.scope,target:"b"},requires:["a"],conflicts:[]};
  expect(incompatibleRules(rule,[rule,other])).toBe(true);
  expect(incompatibleRules(rule,[rule,{...other,requires:["c"]}])).toBe(true);
  expect(incompatibleRules(rule,[rule])).toBe(false);
});
it("keeps platform-limited recommendations off universal pages", () => {
  const choice = { gameSlug:"example",slug:"linux",platforms:["Linux"],status:"active",visibility:"public" } as Edition;
  const item: PublicEvidence = {...note,scope:{...note.scope,topic:"recommendation",platform:"All"},archive:undefined,recommendedEdition:"linux"};
  expect(reasonForReview(item,{game,editions:[choice]})).toMatch(/unavailable/);
  expect(reasonForReview({...item,scope:{...item.scope,platform:"Linux"}},{game,editions:[choice]})).toBeUndefined();
});
it("uses safe explanations for scoped configurations and keeps selectors private", () => {
  const fixes = {configs:[{writer:"hardware-defaults",platforms:["win32"],excludeEditions:["skip"]}],
    saves:{win32:{path:{directory:{ancestor:"{exeDir}",marker:"internal",child:"saves"},files:["*.sav"]},verified:"private"}}} as Parameters<typeof platformFacts>[0];
  const output = platformFacts(fixes,game.platforms);
  expect(output.setup).toHaveLength(1);
  expect(platformFacts(fixes,game.platforms,"skip").setup).toHaveLength(0);
  expect(output.saves[0].selection).toContain("saves");
  expect(JSON.stringify(output)).not.toMatch(/internal|private/);
  expect(technicalFacts(game).setup[0].detail).toContain(".NET Desktop Runtime 8");
});
it("marks inherited and estimated hardware evidence and never labels targets as measured", () => {
  const data = hardwareFacts({game:{...game,hardwareRequirements:{min:{ramMB:4096},provenance:{source:"developer"}}},
    edition:{hardwareRequirements:{min:{ramMB:8192},target:{fps:60}}} as Edition});
  expect(data).toContainEqual(["Minimum","8192 MB RAM"]);
  expect(data).toContainEqual(["Performance target","60 FPS"]);
  expect(data).toContainEqual(["Sources","Game · Developer documented / Edition · Unverified"]);
});
it("groups aliases and edition demand, excludes branded terms and avoids outputting queries", () => {
  const audit = {source:"fixtures",redirects:[],rows:[{game:"example",url:"/games/example",aliases:["/games/old"],guides:[],
    editionPages:[{url:"/games/example/editions/a"}],modPages:[{url:"/mods/held",held:true}],controls:[],comparison:true,mods:0,
    modCompatibility:0,requirements:true,multiplayer:false,saveLocations:false,compatibilitySetup:false,recentSourceCheck:true,missingEditionLinks:0,modHolds:1}]};
  const data = {start:"2026-01-01",end:"2026-02-01",search:["/games/old","/games/example/editions/a","/games/example?tab=media","https://external.test/games/example"].map((page,i) =>
    ({page,query:i===2?"playbound":"private save folder",position:4,clicks:1,impressions:10})),indexing:[],outcomes:[]};
  const report = discoveryReport(audit,data,"https://example.org");
  expect(report.unmapped).toBe(1);
  expect(report.families[0]).toMatchObject({clicks:2,queryCount:1,eligible:2,opportunities:[{topic:"saves",impressions:20,action:"Gather evidence"}]});
  expect(JSON.stringify(report)).not.toContain("private");
});

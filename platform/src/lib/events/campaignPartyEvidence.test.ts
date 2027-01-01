import { expect, it, vi } from "vitest";
import { codeRegistries } from "../integrations/registries";
import { computeGameIntegrations, type IntegrationInput } from "../integrations/status";
import type { Edition } from "../editionTypes";
import type { Game } from "../data/types";
import { catalogParty } from "../multiplayer/catalogParty";
import { catalogLaunchFixes } from "../launcherInstall";
import { partyEvidenceScope, reviewedPartyEvidence } from "./campaignPartyEvidence";
import { campaignReview, reviewEntry } from "./campaignReview";
import * as scoring from "./campaignScoring";
import { campaignCheck } from "./campaignVerification";
import reviews from "./campaignPartyEvidence.json";
import audit from "./campaignAudit.json";

function challenge() {
  const slug = "hearthstone";
  const game = {
    slug, title:"Hearthstone", platforms:["Windows"], launchMethods:["install"],
    tags:["Indie"], features:["Multiplayer","Singleplayer","Cross-play"],
    genres:["Strategy"], art:{}, systemRequirements:{ min:"", recommended:"" },
    launcherInstall:{enabled:true, kind:"external", url:"https://hearthstone.blizzard.com",
      knownExePaths:["%PROGRAMFILES(X86)%\\Hearthstone\\Hearthstone.exe",
        "%PROGRAMFILES%\\Hearthstone\\Hearthstone.exe","Hearthstone.exe"]},
  } as Game;
  return {game, editions:[] as Edition[], routes:new Set(["Online"]),
    adapter:codeRegistries.adapter(slug), party:catalogParty(game)};
}

const setup = { source:"Campaign setup", status:"todo", detail:"Online · Check result" } as const;

it("checks the runtime DOSBox selection without overriding stored revocations", () => {
  const recipe = {enabled:true, kind:"external", url:"https://www.gog.com/en/game/syndicate_wars"} as const;
  const slug = "syndicate-wars";
  expect(catalogLaunchFixes(slug,recipe)).toEqual({gogDosBox:true});
  expect(catalogLaunchFixes(slug,{...recipe,fixes:{gogDosBox:true}})).toEqual({gogDosBox:true});
  expect(catalogLaunchFixes(slug,{...recipe,fixes:{gogDosBox:false}})).toEqual({gogDosBox:false});
  expect(catalogLaunchFixes(slug,{...recipe,fixes:null})).toBeNull();
  expect(catalogLaunchFixes(slug,{...recipe,fixes:{}})).toEqual({});
  expect(catalogLaunchFixes(slug,{...recipe,url:"https://example.org/other"})).toBeNull();
});
const report = (change:Partial<IntegrationInput> = {}) =>
  computeGameIntegrations({game:challenge().game, editions:[], modCount:0, ...change}, codeRegistries);

it("shows an unresolved party fingerprint only for a known, unhosted configuration", () => {
  const { game } = challenge();
  const input = {game:{...game, launcherInstall:{...game.launcherInstall!, url:"https://example.org/private-package"}},hasServerOption:false};
  const original = report(input);
  const first = original.clientInspection;
  expect(first?.signature).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.stringify(first)).not.toContain("private-package");
  expect(original.systems.campaigns.status).toBe("todo");
  const withVersion = (version?:string) => report({...input, game:{...input.game,
    launcherInstall:{...input.game.launcherInstall, lastVersionCheckAt:"2027-01-01",
      versionCheckStatus:"ok",versionCheckNote:"No change",detectedVersion:version}
  }}).clientInspection;
  expect(withVersion()?.signature).toBe(first?.signature);
  expect(withVersion("2.0")?.signature).not.toBe(first?.signature);
  expect(report({...input,hasServerOption:undefined}).clientInspection).toBeUndefined();
  expect(report({...input,hasServerOption:true}).clientInspection).toBeUndefined();
  expect(report({...input,campaign:setup}).clientInspection).toBeUndefined();
  const alias = {gameSlug:game.slug,slug:"official",type:"official",isDefault:true,verified:true,
    visibility:"hidden",status:"active",installMethod:"steam",installConfig:{steam:{appId:"123"}}} as Edition;
  const inspect = (ed:Edition) => report({...input,editions:[ed]}).clientInspection;
  const second = inspect(alias);
  expect(second?.signature).toBeDefined();
  expect(second?.signature).not.toBe(first?.signature);
  expect(inspect({...alias,visibility:"public"})?.signature).not.toBe(second?.signature);
  expect(inspect({...alias,verified:false})).toBeUndefined();
  expect(inspect({...alias,isDefault:false})?.signature).not.toBe(second?.signature);
  expect(inspect({...alias,installConfig:{steam:{appId:"124"}}})?.signature).not.toBe(second?.signature);
});

it("applies a review only to the exact friend challenge and keeps the original investigation visible", () => {
  const {game} = challenge();
  const current = report();
  expect(current.systems.campaigns.status).toBe("na");
  expect(current.campaignReview).toMatchObject({level:"Unsupported",scoring:"none",
    alternative:{level:"Partial",data:audit.hearthstone.data,next:audit.hearthstone.next}});
  expect(reviewEntry(game.slug,setup).status).toBe("todo");
  expect(campaignReview(game.slug,setup)?.level).toBe("Partial");
  for (const change of [
    {hasServerOption:true}, {game:{...game,tags:["LAN"]}},
    {game:{...game,platforms:["Windows","Linux"]}},
    {game:{...game,launcherInstall:{...game.launcherInstall!,url:"https://example.org/other"}}},
    {game:{...game,launcherInstall:{...game.launcherInstall!,launchArgs:["--league"]}}},
    {editions:[{gameSlug:game.slug,slug:"custom",status:"active",visibility:"hidden"} as Edition]},
  ]) {
    const changed = report(change);
    expect(changed.systems.campaigns.status).toBe("todo");
    expect(changed.campaignReview?.alternative).toBeUndefined();
  }
  for (const status of ["live","failed","blocked","todo"] as const) {
    const campaign={status,source:"Reader",detail:"accepted match 2027-01-01"};
    expect(report({campaign}).systems.campaigns).toEqual(campaign);
    expect(report({campaign}).campaignReview?.alternative).toBeUndefined();
  }
});

it("rechecks changes to connection steps, client identity, active modes and readers", () => {
  const input = challenge();
  const {adapter,party} = input;
  expect(reviewedPartyEvidence(input,setup)?.slug).toBe(input.game.slug);
  for (const changed of [
    {...input,adapter:{...adapter,registered:false}},
    {...input,adapter:{...adapter,partySteps:["Play ranked"]}},
    {...input,adapter:{...adapter,optionalLan:true}},
    {...input,routes:new Set(["Online","Dedicated"])},
    {...input,party:{...party,launchable:false}},
    {...input,party:{...party,modes:["dedicated" as const]}},
  ]) expect(reviewedPartyEvidence(changed,setup)).toBeUndefined();
  expect(reviewedPartyEvidence(input,{...setup,source:"file reader"})).toBeUndefined();
  expect(reviewedPartyEvidence(input,{...setup,status:"blocked"})).toBeUndefined();
  const spy = vi.spyOn(scoring, "scoringPath").mockReturnValue({kind:"lookup",capture:"OpenDota match API"});
  try { expect(reviewedPartyEvidence(input,setup)).toBeUndefined(); } finally { spy.mockRestore(); }
});

it("requires a complete, verified edition set and treats a changed package as new evidence", () => {
  const input = challenge();
  const port = {gameSlug:input.game.slug,slug:"port",verified:true,visibility:"public",status:"active",
    type:"community",installMethod:"external_installer",installConfig:{external_installer:{url:"https://example.org/one"}}} as Edition;
  const withPort = (ed:Edition) => partyEvidenceScope({...input,editions:[ed]});
  const valid = withPort(port);
  expect(valid?.editions).toEqual(["port"]);
  expect(valid?.packageDigest).not.toBe(withPort({...port,version:"2"})?.packageDigest);
  expect(valid?.packageDigest).not.toBe(withPort({...port,installConfig:{}})?.packageDigest);
  expect(withPort({...port,verified:false})).toBeUndefined();
  expect(withPort({...port,visibility:"hidden"})).toBeUndefined();
  expect(partyEvidenceScope({...input,editions:[port,port]})).toBeUndefined();
  expect(reviewedPartyEvidence({...input,editions:[port]},setup)).toBeUndefined();
});

it.each(Object.entries(reviews))("keeps %s out of campaign credit and preserves the broader review", (slug,row) => {
  expect(scoring.scoringPath(slug).kind).toBe("none");
  expect(row.reference).toMatch(/^https:\/\//);
  expect(row.finding.length).toBeGreaterThan(80);
  expect(row.routes).not.toMatch(/Dedicated/);
  expect(row.editions.length).toBe(new Set(row.editions).size);
  expect(campaignCheck(slug,[],false,{})).toBeUndefined();
  expect(reviewEntry(slug,setup).status).toBe("todo");
  expect(campaignReview(slug,setup)?.level).toBe(audit[slug as keyof typeof audit].level);
});

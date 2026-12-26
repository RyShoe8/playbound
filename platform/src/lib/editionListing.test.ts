import { describe, it, expect } from "vitest";
import { games } from "./data/games";
import type { Edition } from "./editionTypes";
import { baseInstalledFrom, baseReleaseSlugs, editionDetection, editionNeedsBase } from "./editionInstalled";
import { toEditionListing } from "./editionListing";
import { editionPayloadSchema } from "./editionPayload";
import { downloadSize } from "./downloadSize";
describe("edition browse listing", () => {
 it("uses an installer archive size independently of the base game", () => {
   const parsed = editionPayloadSchema.shape.installConfig.parse({
     playbound_installer: { kind: "direct-zip", url: "https://example.org/game.zip", sizeMB: 125000 }
   });
   const installConfig = { playbound_installer: { sizeMB: parsed.playbound_installer?.sizeMB } };
   const [row] = toEditionListing(game, [{ ...edition, installMethod: "playbound_installer", installConfig }]);
   expect(downloadSize(row.sizeMB)).toBe("125 GB");
 });
 const game = games[0];
 const edition: Edition = {id:"fixture",gameSlug:game.slug,shortDescription:"",description:"",type:"community",sortOrder:1,isDefault:false,links:{},aliases:[],languages:[],patchNotes:[],faq:[],verified:false,verificationLevel:"playbound_verified",slug:"community",name:"Community Build",status:"active",visibility:"public",virtual:false,branding:{heroImage:"/edition.jpg",screenshots:[],videos:[]},platforms:["Linux"],features:["Co-op"],tags:[],installMethod:"official_download",installConfig:{official_download:{sizeMB:123}}};
 it("checks multiplayer and installation requirements individually for each edition", () => {
   const online = { ...edition, features: ["Online Multiplayer"] };
   const [solo, hosted, addon, standalone, store] = toEditionListing(game, [
     { ...edition, features: ["Single Player"] },
     { ...edition, type: "private", features: [] },
     { ...online, isStandalone: true, installConfig: {playbound_installer:{requiresBaseDir:true}} },
     { ...online, isStandalone: true },
     { ...online, isStandalone: true, installMethod: "steam" }
   ]);
   expect(solo.editionParty).toBe(false);
   expect(hosted.editionParty).toBe(true);
   expect(addon).toMatchObject({editionParty:true, standaloneParty:false});
   expect(standalone).toMatchObject({editionParty:true, standaloneParty:true});
   expect(store).toMatchObject({editionParty:true, standaloneParty:false});
 });
 it("allows a project launcher to verify ownership without locating a base game", () => {
  const recipe = { kind:"direct-installer", verifiesOwnership:true, knownExePaths:["client.exe"] };
  expect(editionPayloadSchema.shape.installConfig.parse({playbound_installer:recipe})).toMatchObject({playbound_installer:recipe});
  const client: Edition = { ...edition, isStandalone:false, installMethod:"playbound_installer",
    installConfig: { playbound_installer: recipe } };
  expect(editionNeedsBase(client)).toBe(false);
  expect(editionDetection(client)).toMatchObject({detect:{knownExePaths:["client.exe"]}});
  expect(baseReleaseSlugs([client])).not.toContain(client.slug);
  for (const override of [{requiresBaseDir:true}, {verifiesOwnership:false}, {kind:"locate-then-zip"}]) {
    const patch = {...client,installConfig:{playbound_installer:{...recipe,...override}}};
    expect(editionNeedsBase(patch)).toBe(true);
    expect(editionDetection(patch)).toEqual({});
  }
 });
 it("distinguishes the original from other installs", () => {
  const original: Edition = {...edition,type:"official",slug:"classic-dos"};
  expect(editionNeedsBase(original)).toBe(false);
  expect(editionNeedsBase({...edition,isStandalone:true})).toBe(false);
  expect(editionNeedsBase({...edition,isDefault:true})).toBe(true);
  expect(editionNeedsBase({...edition,isStandalone:true,installConfig:{playbound_installer:{requiresBaseDir:true}}})).toBe(true);
  const keys=baseReleaseSlugs([original,edition]);
  expect(baseInstalledFrom(null,keys)).toBe(false);
  expect(baseInstalledFrom({editionSlug:"community"},keys)).toBe(false);
  expect(baseInstalledFrom({editionSlug:"community",installedEditions:["classic-dos"]},keys)).toBe(true);
  expect(baseInstalledFrom({editionSlug:null},keys)).toBe(true);
 });
 it("preserves the edition URL, artwork and compatibility", () => {
  const [row]=toEditionListing(game,[edition]);
  expect(row.slug).toBe(game.slug+"/editions/community");
  expect(row.parentGameSlug).toBe(game.slug);
  expect(row.parentGameTitle).toBe(game.title);
  expect(row.title).toBe("Community Build");
  expect(row.platforms).toEqual(["Linux"]);
  expect(row.coverImage).toBe("/edition.jpg");
  expect(row.sizeMB).toBe(123);
 });
 it("does not present hidden, archived or synthesized base games as editions", () => {
  expect(toEditionListing(game,[{...edition,virtual:true},{...edition,visibility:"hidden"},{...edition,status:"archived"}])).toEqual([]);
 });
 it("leaves a game's own store release on the game card, not in Editions", () => {
  expect(toEditionListing(game,[{...edition,type:"official",slug:"strikers-club-steam"},{...edition,type:"remaster",slug:"official"}])).toEqual([]);
 });
});

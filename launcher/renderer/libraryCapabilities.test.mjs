import {partyAllowed,watchPartyAccess} from "./passAccess.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createPartyStore } from "./partyStore.js";
import { createRequire } from "node:module";

const requireCjs = createRequire(new URL("../main.js", import.meta.url));

const source = fs.readFileSync(new URL("./views/library.js", import.meta.url), "utf8");
function harness() {
  const calls = [];
  const context = { partyAllowed,watchPartyAccess,state: {}, document: { createElement: () => ({ dataset:{},
    style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}}, addEventListener(_event, fn) { this.click = fn; } }) },
    toggleSavesPanel: (...args) => calls.push(args) };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf("const MULTIPLAYER_PATTERNS"), source.indexOf("function buildPlayOnlineButton")), context);
  return { context, calls };
}

test("online multiplayer does not require server browser or direct joining", () => {
  const { context: c } = harness();
  const game = { slug: "online", accessTier:"FREE", isMultiplayer: true, multiplayer: false, hasServerBrowser: false };
  assert.equal(c.gameSupportsParty(game), true);
  const free=c.buildStartPartyButton(game);
  assert.equal(free.textContent, "Start Party");
  assert.notEqual(free.style.display,"none");
  const paid={...game,accessTier:"VALUE"};
  assert.equal(c.buildStartPartyButton(paid).style.display,"none");
  assert.notEqual(c.buildStartPartyButton(paid,{installedHere:true}).style.display,"none");
  assert.equal(c.editionSupportsParty({ slug: "official" }, game), true);
});

test("fresh canonical catalog support beats a stale installed legacy flag", () => {
  const { context: c } = harness();
  assert.equal(c.gameSupportsParty({ slug: "online", multiplayer: false }, { catalogEntry: { isMultiplayer: true } }), true);
});

test("unknown flags retain automatic co-op feature detection", () => {
  const { context: c } = harness();
  const game = { slug: "coop", multiplayer: null, features: ["Online Co-op"] };
  assert.equal(c.gameSupportsParty(game), true);
  assert.equal(c.editionSupportsParty({ slug: "official" }, game), true);
  assert.equal(c.gameSupportsParty({ slug: "unknown" }), false);
});

test("edition-specific multiplayer answers override the parent", () => {
  const { context: c } = harness();
  assert.equal(c.editionSupportsParty({ catalogRecord: { isMultiplayer: false, features: ["Multiplayer"] } }, { isMultiplayer: true }), false);
  assert.equal(c.editionSupportsParty({ installedRecord: { isMultiplayer: true } }, { isMultiplayer: false }), true);
  assert.equal(c.editionSupportsParty({ installedRecord: { partyFeatures: [], features: ["Singleplayer"] } }, { isMultiplayer: true }), true);
});

test("Cloud Saves uses the selected edition and remains available while signed out", () => {
  const { context: c, calls } = harness();
  const block = {}, game = { slug: "saves", cloudSavesSupported: false };
  const button = c.buildCloudSavesButton(block, game, { slug: "modded", installedRecord: { cloudSavesSupported: true } });
  assert.equal(button.textContent, "Cloud Saves");
  button.click({ stopPropagation() {} });
  assert.equal(calls[0][2], "modded");
  assert.equal(c.buildCloudSavesButton(block, { cloudSavesSupported: true }, { installedRecord: { cloudSavesSupported: false } }), null);
  assert.equal(c.buildCloudSavesButton(block, { slug: "unknown" }, {}), null);
});

test("Start Party submits the selected multiplayer edition", async () => {
  const { context: c } = harness();
  let payload, destination;
  c.partyStore = createPartyStore();
  c.state.accountState = { connected: true };
  c.window = { playbound: { createParty: async (value) => { payload = value; return { party: { id: "party-1" } }; } } };
  c.api = { navigateTo(view, options) { destination = [view, options.partyId]; } };
  c.setStatus = () => {};
  const button = c.buildStartPartyButton({ slug: "example", title: "Example", isMultiplayer: false }, {installedHere:true}, {
    slug: "online-edition", name: "Online", installedRecord: { isMultiplayer: true },
  });
  assert.notEqual(button.style.display,"none");
  await button.click({ stopPropagation() {} });
  assert.equal(payload.gameSlug, "example");
  assert.equal(payload.editionSlug, "online-edition");
  assert.equal(c.partyStore.current?.id, "party-1");
  assert.deepEqual(destination, ["friends", "party-1"]);
  assert.equal(button.disabled, false);
});

test("cloud visibility uses the same edition context and policy as save operations", () => {
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const received = [];
  const c = { resolveSaveContext: (slug, edition) => ({ slug, edition }), saveLocations: {
    supportsCloudSaves: (slug, context) => { received.push([slug, context.edition]); return context.edition === "supported"; },
  } };
  vm.createContext(c);
  vm.runInContext(main.slice(main.indexOf("function libraryCloudSavesSupported("), main.indexOf("function listInstalledGames(")), c);
  assert.equal(c.libraryCloudSavesSupported("example", "supported"), true);
  assert.equal(c.libraryCloudSavesSupported("example", "unsupported"), false);
  assert.deepEqual(received, [["example", "supported"], ["example", "unsupported"]]);
});

test("installed payload preserves canonical multiplayer and unknown values", () => {
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const records = { online: { exe: "game.exe" }, unknown: { exe: "other.exe" },
    imported: { custom: true, steamImportId:"440", exe: "third.exe", hasControllerSupport: true, controllerSupport: "Partial controller support" } };
  const c = { process, steamAppIdFor:()=>null,steamAppIdForEntry:()=>null, loadSettings: () => ({}), loadState: () => records, ensureGameInstallRecord: (r) => r, syncGameInstallSummary() {},
    installedEditionsPayload: () => [], playableExePath: (r) => r.exe,
    catalogEntry: (slug) => slug === "online" ? { isMultiplayer: true, multiplayer: false } : null,
    resolveMediaUrl: () => null, libraryCloudSavesSupported: (slug) => slug === "online",
    require: (name) => name.endsWith("/uniqueLibraryInstalls") ? requireCjs("./services/uniqueLibraryInstalls.js")
      : name.endsWith("/importUninstall") ? requireCjs("./services/importUninstall.js")
      : ({ storeControllerSupport: () => null }) };
  vm.createContext(c);
  vm.runInContext(main.slice(main.indexOf("function listInstalledGames("), main.indexOf("function listInstalledMods(")), c);
  const games = c.listInstalledGames();
  assert.equal(games.find(g=>g.slug==="imported").steamProgressId,"440");
  assert.equal(games.find((g) => g.slug === "online").isMultiplayer, true);
  assert.equal(games.find((g) => g.slug === "online").cloudSavesSupported, true);
  assert.equal(games.find((g) => g.slug === "unknown").multiplayer, null);
  assert.equal(games.find((g) => g.slug === "imported").hasControllerSupport, true);
  assert.equal(games.find((g) => g.slug === "imported").controllerSupport, "Partial controller support");
});

test("save management appears once per installed edition", () => {
  assert.doesNotMatch(source, /Cloud saves & backups|const cloudButton = saveEdition/);
  assert.equal((source.match(/if \(!cloudButton\) (?:rowMenuItems|menuItems)\.push\(localBackupAction/g) || []).length, 2);
  const {context,calls} = harness();
  const action = context.localBackupAction("card", {}, {slug:"campaign"});
  assert.equal(action.label,"Local backups");
  action.onClick();
  assert.equal(calls[0][2],"campaign");
});

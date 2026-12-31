import assert from "node:assert/strict";
import test from "node:test";
import { browserEditionPartyUrl, browserPartyUrl, catalogGameSupportsParty, catalogGameSupportsOnlineParty, partyEditionChoices } from "./partyGameEligibility.js";

test("party installs use the selected network build and respect negative catalog decisions", () => {
  const a = { editionSlug: "a", editionParty: true };
  const b = { editionSlug: "b", features: ["Online Multi-player"] };
  const c = { editionSlug: "c", editionParty: false, features: ["Multiplayer"] };
  assert.deepEqual(partyEditionChoices([a,b,c], "a"), [a]);
  assert.deepEqual(partyEditionChoices([a,b,c], null), [a,b]);
  assert.deepEqual(partyEditionChoices([c,{slug:"solo"}], "c"), []);
});

test("a browser edition URL cannot follow the party to a different game, client or mode", () => {
  const p = { gameSlug:"example", editionSlug:"browser" };
  const configSync = { ...p, browserEditionUrl:"https://example.com/play" };
  assert.equal(browserEditionPartyUrl({...p,configSync}), configSync.browserEditionUrl);
  for (const change of [{gameSlug:"other"},{editionSlug:"base"},{hostMode:"self"},{modSlugs:["mod"]}]) {
    assert.equal(browserEditionPartyUrl({...p,configSync,...change}),null);
  }
  assert.equal(browserEditionPartyUrl({...p,configSync:{...configSync,browserEditionUrl:"file:///a"}}),null);
});

test("only explicit browser builds open a website when joining a party", () => {
  const browserGame = { kind: "external", browserPlayable: true, isMultiplayer: true, url: "https://bigboard.games/" };
  assert.equal(browserPartyUrl(browserGame), browserGame.url);
  assert.equal(catalogGameSupportsParty(browserGame), true);
  for (const change of [
    { browserPlayable: false }, { kind: "direct-zip" }, { partyLaunchable: false },
    { url: "steam://install/123" }, { url: "javascript:alert(1)" }, { url: "https://user:password@example.com" },
  ]) assert.equal(browserPartyUrl({ ...browserGame, ...change }), null);
  // Located GOG / Steam copies still enter the installed-game path.
  assert.equal(browserPartyUrl({ kind: "external", url: "https://www.gog.com/en/game/ballisticng" }), null);
});

test("GOG ROM netplay games stay in the party picker", () => {
  for (const slug of ["baseball-stars-2", "soccer-brawl", "super-sidekicks"]) {
    assert.equal(catalogGameSupportsParty({
      slug,
      isMultiplayer: true,
      kind: "external",
      url: "goggalaxy://openGameView/2020914910",
      knownExePaths: ["C:\\GOG Games\\BASEBALL STARS 2\\bstars2.zip"],
    }), true, slug);
  }
});

test("a website-only external game cannot be selected for a launcher party", () => {
  assert.equal(catalogGameSupportsParty({ isMultiplayer: true, kind: "external", url: "https://example.org" }), false);
  assert.equal(catalogGameSupportsParty({ isMultiplayer: true, kind: "external", url: "goggalaxy://openGameView/123" }), false);
});

test("the site-provided party flag is authoritative", () => {
  assert.equal(catalogGameSupportsOnlineParty({ partyLaunchable: false, isMultiplayer: true, features: ["Multiplayer"] }), false);
  assert.equal(catalogGameSupportsParty({ partyLaunchable: true, kind: "external" }), true);
  assert.equal(catalogGameSupportsOnlineParty({ partyLaunchable: true, features: [] }), true);
  assert.equal(catalogGameSupportsParty({ partyLaunchable: false, isMultiplayer: true, kind: "direct-zip" }), false);
});

test("online card CTA uses isMultiplayer, not the legacy server-browser flag", () => {
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "battlefield-1942-anthology", isMultiplayer: true,
    multiplayer: false, features: ["Multiplayer"],
  }), true);
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "baseball-stars-2", isMultiplayer: true,
    multiplayer: false, features: ["Online Multiplayer"],
  }), true);
  assert.equal(catalogGameSupportsOnlineParty({
    isMultiplayer: false, multiplayer: true, features: ["Multiplayer"],
  }), false);
});

test("local-only co-op does not advertise an online party", () => {
  assert.equal(catalogGameSupportsOnlineParty({
    isMultiplayer: true, features: ["Co-op", "Couch Co-Op"],
  }), false);
  assert.equal(catalogGameSupportsOnlineParty({
    isMultiplayer: true, features: ["Co-op"],
  }), true);
});

test("a singleplayer base game with a networked edition gets Start Party", () => {
  const daggerfall = {
    slug: "daggerfall", isMultiplayer: false, partyLaunchable: true, features: ["Singleplayer"],
    editions: [{ features: ["Singleplayer"] }, { features: ["Online Multiplayer", "Singleplayer"] }],
  };
  assert.equal(catalogGameSupportsOnlineParty(daggerfall), true);
  assert.equal(catalogGameSupportsOnlineParty({ ...daggerfall, partyLaunchable: false }), false);
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "rimworld", isMultiplayer: true, partyLaunchable: true, features: ["Singleplayer"],
    editions: [{ features: ["Singleplayer"] }, { features: ["Multiplayer", "Mod Support"] }],
  }), true);
});

test("couch-mode games get Start Party even though their tags are local-only", () => {
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "openseek", isMultiplayer: true, couchParty: true, partyLaunchable: true, features: ["Co-op", "Couch Co-Op", "Split-Screen Co-op"],
  }), true);
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "openseek", isMultiplayer: true, couchParty: true, partyLaunchable: false, features: ["Couch Co-Op"],
  }), false);
  assert.equal(catalogGameSupportsOnlineParty({
    slug: "local-only", isMultiplayer: true, features: ["Co-op", "Couch Co-Op"],
  }), false);
});

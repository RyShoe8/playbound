import { expect, it } from "vitest";
import { getOfficialPartySteps, lanPartySteps } from "./adapters";
import { hostedPayloadFromDoc } from "../gameHost/provision";
import { lanPayloadFromDoc } from "../virtualLan/provision";
import { getPartyHostableGame } from "../gameHost/catalog";
import { hostModesFor, isValidHostMode } from "./hostModes";
import { catalogIntegrationEntries, setCatalogIntegrations } from "../integrations/overlay";
import { applyConfigSync } from "../playTogether/party/serialize";
import type { PartyPayload, ConfigSyncResult } from "../playTogether/types";

const publicRooms = [
  "arma-cold-war-assault-remastered", "arma-cold-war-assault-remastered:csla-ii",
  "arma-cold-war-assault-remastered:fdfmod", "alien-swarm:alien-swarm-reactive-drop",
  "assaultcube", "counter-strike-2", "counter-strike-source", "earth-2140-trilogy:opene2140",
  "fistful-of-frags", "goldeneye-source", "hedgewars", "hypersomnia", "medal-of-honor-allied-assault",
  "medal-of-honor-allied-assault:openmohaa", "no-more-room-in-hell", "openttd", "openttd:jgrpp",
  "red-eclipse", "rimworld:rimworld-together", "rollercoaster-tycoon:openrct2", "space-station-14",
  "space-station-14:frontier-station", "starcraft", "team-fortress-2", "team-fortress-2:open-fortress",
  "teeworlds", "teeworlds:ddnet", "morrowind:tes3mp", "unturned",
];

const personal = [
  "alien-swarm:alien-swarm-reactive-drop", "c-dogs-sdl", "dungeon-keeper-gold", "dungeon-keeper-gold:keeperfx",
  "flightgear", "freelancer:freelancer-hd-fluf", "freelancer:liberty", "freelancer:discovery",
  "freelancer:freelancer-vanilla", "freelancer:crossfire", "freelancer:shattered-worlds", "hedgewars",
  "marathon-2", "marathon-2:marathon-infinity", "openttd", "openttd:jgrpp", "re-volt-rvgl:rvgl-original",
  "re-volt-rvgl:rvgl-online", "star-wars-dark-forces-remaster:co-op-edition", "space-station-14",
  "space-station-14:frontier-station", "starcraft", "teeworlds", "teeworlds:ddnet", "morrowind:tes3mp",
  "triplea", "triplea:triplea-portable",
];

const dedicated = [
  "assaultcube", "bombsquad", "counter-strike-2", "earth-2140-trilogy", "earth-2140-trilogy:opene2140",
  "hedgewars", "hypersomnia", "medal-of-honor-allied-assault", "medal-of-honor-allied-assault:openmohaa",
  "openttd", "re-volt-rvgl", "re-volt-rvgl:rvgl-original", "re-volt-rvgl:rvgl-online", "space-station-14",
  "team-fortress-2", "team-fortress-2:open-fortress", "teeworlds", "morrowind:tes3mp", "triplea", "triplea:triplea-portable",
];

it.each(publicRooms)("describes the public server in %s", key => {
  const [s, e = "official"] = key.split(":");
  expect(isValidHostMode(s, "public", e)).toBe(true);
  expect(getOfficialPartySteps(s, "public", e)).toHaveLength(2);
  expect(getOfficialPartySteps(s, "couch", e)).toEqual([]);
  expect(getOfficialPartySteps(s, "public", "unknown-build")).toEqual([]);
});

it.each(personal)("uses the party network for %s without duplicating the join panel", key => {
  const [s, e = "official"] = key.split(":");
  expect(isValidHostMode(s, "self", e)).toBe(true);
  expect(lanPayloadFromDoc(s, "self", null, e).steps).toHaveLength(2);
  expect(getOfficialPartySteps(s, "self", e)).toEqual([]);
  expect(lanPartySteps(s, e, ["Custom steps"])).toEqual(["Custom steps"]);
});

it.each(dedicated)("serves steps alongside the selected host for %s", key => {
  const [s, e = "official"] = key.split(":");
  expect(isValidHostMode(s, "dedicated", e)).toBe(true);
  const room = hostedPayloadFromDoc(s, "dedicated", null, e);
  expect(room.enabled).toBe(true);
  expect(room.steps).toHaveLength(2);
  expect(getOfficialPartySteps(s, "dedicated", e)).toEqual([]);
});

it.each([["openttd", "jgrpp"], ["space-station-14", "frontier-station"]])(
  "keeps %s forks off the stock binary", (slug, edition) => {
    expect(hostModesFor(slug, edition)).toEqual(expect.arrayContaining(["public", "self"]));
    expect(isValidHostMode(slug, "dedicated", edition)).toBe(false);
    expect(getPartyHostableGame(slug, edition)).toBeNull();
    expect(hostedPayloadFromDoc(slug, "dedicated", null, edition).enabled).toBe(false);
    expect(getPartyHostableGame(slug, "official")?.slug).toBe(slug);
  });

it("keeps disabled parties and catalog overrides ahead of the built-in instructions", () => {
  const snapshot = catalogIntegrationEntries();
  try {
    setCatalogIntegrations([["openttd", { party: { enabled: false } }]]);
    expect(getOfficialPartySteps("openttd", "public")).toEqual([]);
    expect(lanPartySteps("openttd", "official", [])).toEqual([]);
    expect(hostedPayloadFromDoc("openttd", "dedicated", null).steps).toEqual([]);
    setCatalogIntegrations([["openttd", { multiplayer: { adapterType: "official", client: { inGameSteps: ["Custom"] } } }]]);
    expect(getOfficialPartySteps("openttd", "public")).toEqual([]);
    expect(getOfficialPartySteps("openttd", null)).toEqual(["Custom"]);
    expect(lanPartySteps("openttd", "jgrpp", [])).toEqual([]);
  } finally {
    setCatalogIntegrations(snapshot);
  }
});

it.each([
  ["self", "marathon-2", "marathon-infinity", "Marathon Infinity"],
  ["public", "teeworlds", "ddnet", "DDNet"],
  ["dedicated", "team-fortress-2", "open-fortress", "Open Fortress"],
])("refreshes only the instructions when sync supplies a missing %s edition", (hostMode, gameSlug, editionSlug, label) => {
  const party = { hostMode, gameSlug, editionSlug: null, status: "forming", members: [],
    hosted: { enabled: true, status: "ready", host: "192.0.2.1", port: 10000, steps: ["Old"] },
    lan: { enabled: true, status: "ready", steps: ["Old"] } } as unknown as PartyPayload;
  const sync = { members: [], editionSlug, allInSync: true } as unknown as ConfigSyncResult;
  const updated = applyConfigSync(party, { sync, status: 200 });
  const guide = hostMode === "self" ? updated.lan.steps : hostMode === "dedicated" ? updated.hosted.steps : updated.inGameSteps;
  expect(guide?.join(" ")).toContain(label);
  expect(updated.hosted).toMatchObject({ status: "ready", host: "192.0.2.1", port: 10000 });
  expect(updated.lan.status).toBe("ready");
  expect(party.lan.steps).toEqual(["Old"]);
  expect(party.hosted.steps).toEqual(["Old"]);
});

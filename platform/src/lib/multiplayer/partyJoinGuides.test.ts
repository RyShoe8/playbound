import { expect, it } from "vitest";
import { getHostedInGameSteps, getOfficialPartySteps, lanPartySteps } from "./adapters";

it.each([
  ["beyond-all-reason", "official", "spectating"],
  ["renegade-x", "official", "Join IP"],
  ["veloren", "official", "character"],
  ["freeciv", "official", "Network Game"],
  ["ysoccer", "official", "home team"],
  ["ysoccer", "ysoccer-tournament", "home team"],
  ["star-wars-jedi-knight-ii", "jk2mv", "JK2MV"],
  ["star-wars-jedi-knight-ii", "official", "1.04"],
])("explains the selected public room for %s / %s", (slug, edition, phrase) => {
  expect(getOfficialPartySteps(slug, "public", edition).join(" ")).toContain(phrase);
  expect(getOfficialPartySteps(slug, "public", "different-client")).toEqual([]);
  expect(getOfficialPartySteps(slug, "self", edition)).toEqual([]);
});

it.each(["star-wars-jedi-knight-ii", "veloren", "freeciv", "ysoccer"])("shows one set of dedicated steps for %s", slug => {
  expect(getHostedInGameSteps(slug)).toHaveLength(2);
  expect(getOfficialPartySteps(slug, "dedicated")).toEqual([]);
});

it("explains the two-connection start only when joining a YSoccer server", () => {
  const hosted = getHostedInGameSteps("ysoccer");
  expect(getOfficialPartySteps("ysoccer", "public", "ysoccer-tournament")).toEqual(hosted);
  expect(hosted.join(" ")).toContain("starts automatically");
  expect(getOfficialPartySteps("ysoccer", "couch", "official")).toEqual([]);
});

it("explains the Cry of Fear network prerequisite without offering an unverified PlayBound host", () => {
  expect(getOfficialPartySteps("cry-of-fear", null, "official").join(" ")).toContain("same network");
  expect(getOfficialPartySteps("cry-of-fear", "public")).toEqual([]);
  expect(getOfficialPartySteps("cry-of-fear", null, "unreviewed")).toEqual([]);
});

it.each(["dune-legacy", "openclonk", "renegade-x", "veloren"])("keeps overlay steps ahead of %s fallback guidance", slug => {
  expect(lanPartySteps(slug, "official", [])).toHaveLength(2);
  expect(lanPartySteps(slug, "official", ["Use this network"])).toEqual(["Use this network"]);
  expect(lanPartySteps(slug, "different-client", [])).toEqual([]);
});

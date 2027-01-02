import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { missionNames, previewCards } from "../../../public/library-owned/campaignSamples.mjs";
import { accessBadge, campaignAccess, campaignClip, campaignPicture, campaignReady, campaignSections, filterCampaigns, filtersActive, noFilters, orderCampaigns, sectionPreview, spotlightCampaigns } from "../../../public/library-owned/campaignBrowse.mjs";
import { previewCampaign } from "./campaignPreview";

const shelf = { installed: ["freedoom"], owned: ["factorio"], paid: ["factorio", "dune-2000"] };
const rooms = { enabled: true, startable: ["openra"], routes: ["coop-ooze", "coop-serpulo"], solo: [] };
const keys = (filters: object) => filterCampaigns({ ...noFilters, ...filters }, shelf, rooms).map(card => card.key);

describe("campaign order", () => {
  it("puts installed games first, then owned, then free, then paid", () => {
    const ranks = orderCampaigns(previewCards, shelf, rooms).map(card =>
      card.slug === "freedoom" ? 0 : card.slug === "factorio" ? 1 : card.slug === "dune-2000" ? 3 : 2);
    expect(ranks).toEqual([...ranks].sort());
    expect(ranks).toHaveLength(previewCards.length);
  });
  it("treats a paid game somebody owns as theirs", () => {
    const factorio = previewCards.find(card => card.slug === "factorio")!;
    expect(campaignAccess(factorio, shelf)).toBe("library");
    expect(accessBadge(factorio, shelf)).toBe("In library");
    expect(campaignAccess(factorio, { ...shelf, owned: [] })).toBe("paid");
  });
  it("leads each section with campaigns that are open, and lists every campaign once", () => {
    const sections = campaignSections(previewCards, shelf, rooms);
    expect(sections.map(section => section.key)).toEqual(["library", "free", "paid"]);
    expect(sections[1].cards.slice(0, 3).every(card => campaignReady(card, rooms))).toBe(true);
    expect(new Set(sections.flatMap(section => section.cards)).size).toBe(previewCards.length);
  });
  it("does not let one game with many campaigns fill the first rows", () => {
    const [free] = campaignSections(previewCards, undefined, undefined);
    const games = free.cards.slice(0, sectionPreview).map(card => card.slug);
    expect(new Set(games).size).toBeGreaterThan(4);
    const picks = spotlightCampaigns(shelf, rooms);
    expect(picks[0].slug).toBe("freedoom");
    expect(new Set(picks.map(card => card.slug)).size).toBe(5);
  });
});

describe("campaign filters", () => {
  it("matches the size of a party, not just its limit", () => {
    expect(keys({ players: "1" })).toEqual(["series-mindustry"]);
    expect(keys({ players: "3", game: "The Battle for Wesnoth" })).toEqual(["coop-greatest-quest", "coop-random-conquest", "coop-march-of-justice"]);
    expect(keys({ players: "5" })).toContain("coop-other-world");
    expect(keys({ players: "2" })).not.toContain("coop-world-conquest");
  });
  it("combines style, library, search and open campaigns", () => {
    expect(keys({ style: "versus" })).toEqual(["dead-letter", "northline", "series-valorant", "duel-openarena", "duel-xonotic", "duel-openhv", "duel-unvanquished", "duel-warzone-2100", "duel-luanti", "duel-supertuxkart", "duel-0ad", "duel-red-eclipse", "duel-teeworlds", "duel-openttd", "duel-hypersomnia", "duel-freeciv", "duel-hedgewars", "series-project-reality-bf2", "series-dune-2000",
      "series-goldeneye-source", "series-sonic-robo-blast-2-kart", "series-unreal-tournament",
      "series-star-wars-jedi-knight-jedi-academy", "series-total-annihilation-commander-pack"]);
    expect(keys({ access: "paid" })).toEqual(["series-dune-2000"]);
    expect(keys({ ready: true }).sort()).toEqual(["coop-ooze", "coop-serpulo", "northline"]);
    expect(keys({ access: "library", search: "phase 2" })).toEqual(["coop-second-freedoom"]);
    expect(filtersActive(noFilters)).toBe(false);
    expect(filtersActive({ ...noFilters, search: " " })).toBe(false);
  });
});

it.each(previewCards)("shows the real missions and media for $title", card => {
  expect(missionNames(card)).toEqual(previewCampaign(card.key)!.chapters.map(chapter => chapter.name));
  for (const file of [campaignPicture(card), campaignClip(card)])
    if (file) expect(statSync("public" + file).size).toBeGreaterThan(0);
});

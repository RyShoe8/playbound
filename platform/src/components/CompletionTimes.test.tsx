import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { completionTimes } from "@/lib/completionTimes";
import estimates from "@/lib/completionTimes.json";
import { CompletionTimes } from "./CompletionTimes";

it("shows independent, rounded campaign estimates and their attribution", () => {
  const html = renderToStaticMarkup(<CompletionTimes gameSlug="arma-3" />);
  for (const value of ["Main story", "19.5 h", "Main + side quests", "42.5 h", "Completionist", "120.5 h", "howlongtobeat.com/game/578"]) {
    expect(html).toContain(value);
  }
  expect(completionTimes("ye-guild-clerk")?.rows[0].duration).toBe("37 min");
});

it("hides categories with sparse reports and omits empty cards", () => {
  expect(completionTimes("barotrauma")?.rows.map(row => row.label)).toEqual(["Main story", "Main + side quests"]);
  expect(renderToStaticMarkup(<CompletionTimes gameSlug="simcity-2000" />)).toBe("");
  expect(completionTimes("simcity-2000", "opensc2k")).toBeNull();
  expect(completionTimes("counter-strike-2")).toBeNull();
});

it("uses edition-specific times, labels shared campaigns and never guesses for mods", () => {
  expect(completionTimes("marathon-2", "marathon-infinity")?.sourceUrl).toMatch(/5611$/);
  expect(completionTimes("marathon-2")?.sourceUrl).toMatch(/5610$/);
  expect(completionTimes("morrowind", "openmw")?.scope).toContain("Original campaign");
  expect(completionTimes("morrowind", "rebirth")).toBeNull();
  expect(completionTimes("arma-3", "cold-war-rearmed-iii")).toBeNull();
  expect(completionTimes("arma-cold-war-assault-remastered", "fdfmod")).toBeNull();
  expect(completionTimes("stronghold-crusader-hd", "ucp3-playbound")).toEqual(completionTimes("stronghold-crusader-hd", "ucp3"));
});

it("keeps reviewed records attributable and playable durations positive", () => {
  for (const key of Object.keys(estimates)) {
    const [game, edition] = key.split("/");
    const card = completionTimes(game, edition);
    expect(card?.sourceUrl).toMatch(/^https:\/\/howlongtobeat\.com\/game\/\d+$/);
    expect(card?.rows.every(row => row.reports >= 3 && parseFloat(row.duration) > 0)).toBe(true);
  }
});

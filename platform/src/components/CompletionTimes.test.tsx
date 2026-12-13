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

it("hides unreviewed categories and omits empty cards", () => {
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
    expect(card?.rows.every(row => row.reports > 0 && parseFloat(row.duration) > 0 && (row.reports >= 3 || Boolean(row.sample)))).toBe(true);
  }
});

it("covers Ready and Testing games without substituting remakes or unrelated mods", () => {
  expect(completionTimes("resident-evil")?.sourceUrl).toMatch(/7716$/);
  expect(completionTimes("resident-evil", "shattered")).toBeNull();
  expect(completionTimes("resident-evil-containment")).toBeNull();
  expect(completionTimes("metal-slug")?.rows.map(r => r.label)).toEqual(["Main game", "Main + extras", "Completionist"]);
  expect(completionTimes("metal-slug")?.rows[0].duration).toBe("53 min");
  expect(completionTimes("star-wars-empire-at-war-gold-pack", "thrawns-revenge")).toBeNull();
  expect(completionTimes("disciples-2-gold", "gallean")).toBeNull();
});

it("shows limited samples on screen, including records with no story data", () => {
  const partial = renderToStaticMarkup(<CompletionTimes gameSlug="loria" />);
  expect(partial).toContain("Completionist");
  expect(partial).toContain(">1 report<");
  expect(partial).not.toContain("Main story");
  const shared = renderToStaticMarkup(<CompletionTimes gameSlug="caesar-3" editionSlug="julius" />);
  expect(shared).toContain("Original campaign · Caesar III");
  expect(shared).toContain(">2 reports<");
  expect(shared).toContain("35 h");
});

import type { LaunchFixes } from "./launchFixes";

// IDs from product_id on the corresponding GOG product pages. A purchase
// or a library import alone never establishes a playing session.
const games = new Map<string, [string, string]>([
  ["gangsters-organized-crime", ["gangsters_organized_crime", "1207659108"]],
  ["x-com-ufo-defense", ["xcom_ufo_defense", "1445250340"]],
  ["simcity-2000", ["simcity_2000_special_edition", "1207658969"]],
  ["ninja-masters-haoh-ninpo-cho", ["ninja_mastershaoh_ninpo_cho", "1400947825"]],
  ["shock-troopers", ["shock_troopers", "1633815479"]],
  ["metal-slug-2", ["metal_slug_2", "1241813850"]],
  ["metal-slug-4", ["metal_slug_4", "1773574593"]],
  ["norco-act-one", ["norco_act_one", "1882498589"]],
  ["alpha-mission-ii", ["alpha_mission_2", "1630900859"]],
  ["king-of-the-monsters-2-the-next-thing", ["king_of_the_monsters_2_the_next_thing", "1867335796"]],
  ["last-resort", ["last_resort", "2012333384"]],
  ["robo-army", ["robo_army", "1459016986"]],
  ["samurai-shodown-iv-amakusas-revenge", ["samurai_shodown_iv_amakusas_revenge", "1494927564"]],
  ["sengoku-2", ["sengoku_2", "1574833832"]],
  ["syndicate-wars", ["syndicate_wars", "1207659193"]],
  ["strike-commander", ["strike_commander", "1207659195"]],
  ["slipstream-5000", ["slipstream_5000", "1207658953"]],
  // The store sells Might and Magic 1–6 together. The installed 4–5 game
  // has its own GOG ID and primary task. Never match the bundle's DOSBox.
  ["might-and-magic-4-5-world-of-xeen", ["might_and_magic_6_limited_edition", "1207661233"]],
  ["top-hunter-roddy-and-cathy", ["top_hunter_roddy_cathy", "1635944408"]],
]);

export function gogPresenceProduct(slug: string, recipe?: { enabled?: boolean; kind?: string | null; url?: string | null } | null) {
  const game = games.get(slug);
  if (!game || !recipe?.enabled || recipe.kind !== "external") return;
  if (recipe.url === "https://www.gog.com/en/game/" + game[0]) return game[1];
}

// A null or empty fixes object revokes the inherited launch recipe.
export function usesGogDosBox(product: string | undefined, fixes?: LaunchFixes | null) {
  if (fixes === null || (fixes && !Object.keys(fixes).length) || fixes?.gogDosBox === false) return false;
  return product === "1445250340" || product === "1207658969" || product === "1207659193" || product === "1207659195";
}

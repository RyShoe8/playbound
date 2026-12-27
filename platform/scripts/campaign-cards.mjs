/* The openly licensed campaigns' cards, for the site and the launcher.
 * Run after changing game-host/campaignLibrary.json: node scripts/campaign-cards.mjs */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const setup = {
  "battle-for-wesnoth": c => (c.min === c.max ? `Needs ${c.min} players` : `Needs ${c.min} to ${c.max} players`) + ". One of you creates the game in the Wesnoth lobby and the others join it.",
  freedoom: () => "Everyone must ready up. The launcher opens the game and takes you into your crew’s private room.",
  mindustry: () => "Everyone must ready up. Enter your private /pb code in Mindustry to claim your seat.",
};

export function cardsModule() {
  const library = JSON.parse(fs.readFileSync(new URL("game-host/campaignLibrary.json", root), "utf8"));
  const has = file => fs.existsSync(new URL("public/library-owned/recaps/" + file, root));
  const cards = library.map(c => ({
    slug: c.slug, key: c.key, title: c.title, game: c.game, label: c.label, story: c.story,
    chapters: c.missions.length, sample: c.missions[0].name, setup: setup[c.slug](c),
    min: c.min, max: c.max, library: true,
    credit: `${c.by} · ${c.licence}`, source: c.source, addons: [...c.needs.map(n => n.title), ...(c.addon ? [c.addon.replaceAll("_", " ")] : [])],
    media: has(c.key + ".mp4") && has(c.key + ".jpg"),
  }));
  return "// Made by platform/scripts/campaign-cards.mjs from game-host/campaignLibrary.json.\nexport const libraryCards = " + JSON.stringify(cards, null, 2) + ";\n";
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  fs.writeFileSync(new URL("public/library-owned/campaignLibraryCards.mjs", root), cardsModule());

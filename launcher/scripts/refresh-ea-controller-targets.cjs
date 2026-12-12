"use strict";
// Inventory for profile review, not a production catalog importer.
const fs = require("node:fs");
const path = require("node:path");
const source = "https://www.ea.com/games/library/pc-games";
async function page(number) {
  const response = await fetch(`${source}?page=${number}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`EA page ${number}: ${response.status}`);
  const html = await response.text();
  const payload = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
  if (!payload) throw new Error("EA page format changed");
  return JSON.parse(payload).props.pageProps;
}
async function main() {
  const first = await page(1);
  if (!first.games?.length || !Number.isSafeInteger(first.totalItems) || first.totalItems > 2000) throw new Error("Invalid EA catalog count");
  const games = [...first.games];
  for (let number = 2; number <= Math.ceil(first.totalItems / first.games.length); number++) games.push(...(await page(number)).games);
  const unique = new Map(games.map(game => [game.slug, game]));
  if (unique.size !== first.totalItems) throw new Error("EA catalog changed during pagination; retry before saving");
  const entries = [...unique.values()].map(game => ({ slug: game.slug, title: game.title.trim(),
    source, status: "needs_assessment" }));
  const result = { schemaVersion: 1, retrievedAt: new Date().toISOString(), source,
    scope: "Current public EA PC catalog. Includes bundles and upcoming games; excludes delisted legacy Origin products absent from this listing. Entries are assessment targets, not controller profiles.", entries };
  fs.writeFileSync(path.join(__dirname, "../services/inputEngine/ea-controller-targets.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(`Saved ${entries.length} EA PC assessment targets.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

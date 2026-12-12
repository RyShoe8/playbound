"use strict";
// Run explicitly when reviewing a controller coverage wave. Never run at launch.
const fs = require("node:fs");
const path = require("node:path");
const output = path.join(__dirname, "../services/inputEngine/store-controller-coverage.json");
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.json();
}
async function main() {
  const steamSource = "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/";
  const epicSource = "https://api.egdata.app/collections/most-played";
  const chart = (await json(steamSource)).response;
  const steam = [];
  // Sequential requests avoid bursts against Steam's storefront API.
  for (const rank of chart.ranks.slice(0, 100)) {
    const source = `https://store.steampowered.com/api/appdetails?appids=${rank.appid}&l=english&cc=us`;
    const data = (await json(source))[rank.appid]?.data;
    if (!data) throw new Error(`Steam metadata unavailable: ${rank.appid}`);
    steam.push({ store: "steam", storeId: String(rank.appid), rank: rank.rank, title: data.name,
      type: data.type, support: data.controller_support || (data.categories?.some(category => category.id === 18) ? "partial" : "unknown"), source });
    if (steam.length % 10 === 0) console.log(`Steam metadata: ${steam.length}/100`);
  }
  const epic = [];
  for (let page = 1; page <= 2; page++) {
    const result = await json(`${epicSource}?limit=50&page=${page}`);
    for (const item of result.elements) {
      const controllerTag = item.tags?.find(tag => /controller support/i.test(tag.name));
      epic.push({ store: "epic", offerId: item.id, namespace: item.namespace, itemIds: (item.items || []).map(value => value.id), rank: item.position,
        title: item.title, productSlug: item.productSlug || null,
        support: controllerTag ? "declared" : "unknown",
        evidence: controllerTag?.name || null, source: `${epicSource}?limit=50&page=${page}` });
    }
  }
  if (steam.length !== 100 || epic.length !== 100 || new Set(epic.map(item => item.namespace + ":" + item.offerId)).size !== 100) throw new Error("Incomplete ranking snapshot");
  const result = { schemaVersion: 1, retrievedAt: new Date().toISOString(),
    sources: { steam: steamSource, steamRollupDate: chart.rollup_date, epic: epicSource,
      epicNote: "EGData mirror of Epic Most Played; not an official Epic API." },
    entries: [...steam, ...epic] };
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  console.log(`Saved ${result.entries.length} targets; ${result.entries.filter(item => item.support !== "unknown").length} declare controller support.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

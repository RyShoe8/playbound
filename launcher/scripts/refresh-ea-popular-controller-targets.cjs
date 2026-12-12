"use strict";
// Explicit research command. Popularity is Steam concurrency, not EA app telemetry.
const fs = require("node:fs");
const path = require("node:path");
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.json();
}
async function main() {
  const search = "https://store.steampowered.com/search/results/?publisher=Electronic%20Arts&category1=998&count=100&infinite=1&l=english&start=";
  const ids = new Set();
  for (let start = 0, total = 1; start < total; start += 100) {
    const result = await json(search + start);
    total = result.total_count;
    if (!Number.isFinite(total) || total > 2000) throw new Error("Invalid publisher search pagination");
    for (const match of result.results_html.matchAll(/data-ds-appid="(\d+)"/g)) ids.add(match[1]);
  }
  const entries = [];
  for (const steamId of ids) {
    const source = `https://store.steampowered.com/api/appdetails?appids=${steamId}&l=english&cc=us`;
    const data = (await json(source))[steamId]?.data;
    if (!data || data.type !== "game" || data.release_date?.coming_soon || /demo|friend.s pass|trial|test server|playtest|soundtrack|dedicated server/i.test(data.name)) continue;
    if (!data.publishers?.some(name => /^Electronic Arts(?: Inc\.?)?$/i.test(name))) continue;
    const popularitySource = `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${steamId}`;
    const players = (await json(popularitySource)).response;
    if (players?.result !== 1 || !Number.isFinite(players.player_count)) throw new Error(`Missing popularity data for ${steamId}`);
    entries.push({ store: "ea", steamId, title: data.name,
      support: data.controller_support || (data.categories?.some(category => category.id === 18) ? "partial" : "unknown"),
      playerCount: players.player_count, source, popularitySource, publishers: data.publishers });
    if (entries.length % 20 === 0) console.log(`Assessed ${entries.length} EA PC games`);
  }
  entries.sort((a, b) => b.playerCount - a.playerCount || Number(a.steamId) - Number(b.steamId));
  if (entries.length < 100) throw new Error(`Only ${entries.length} eligible releases; prior target file preserved`);
  const result = { retrievedAt: new Date().toISOString(),
    methodology: "100 released EA-published PC games ranked by Steam concurrent players. Steam is a popularity proxy: EA app/Origin player counts and delisted-only releases are unavailable. Demo, trial and friend-pass apps are excluded. Counts were collected sequentially, not at one instant.",
    candidateCount: entries.length, source: search + "0", entries: entries.slice(0, 100).map((entry, index) => ({ ...entry, rank: index + 1 })) };
  fs.writeFileSync(path.join(__dirname, "../services/inputEngine/ea-popular-controller-targets.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(`Saved ${result.entries.length} ranked targets from ${entries.length} candidates`);
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });

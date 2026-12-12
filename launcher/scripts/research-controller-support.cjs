"use strict";
// Evidence collection only. Exact-name candidates require review before activation.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../services/inputEngine");
const normalize = text => text.replace(/[™®]/g, "").normalize("NFKD").replace(/[^a-z0-9]/gi, "").toLowerCase();
async function json(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw Error(String(r.status)); return await r.json(); }
    catch (e) { if (attempt === 2) throw e; }
  }
}
async function main() {
  const targets = [...require(path.join(root, "store-controller-coverage.json")).entries.filter(x => x.store === "epic" && x.support === "unknown"),
    ...require(path.join(root, "ea-controller-targets.json")).entries.map(x => ({ ...x, store: "ea" }))];
  const file = path.join(root, "controller-support-evidence.json");
  const evidence = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : { retrievedAt: new Date().toISOString(), entries: [] };
  for (const target of targets) {
    const existing = evidence.entries.find(e => e.title === target.title && e.store === target.store);
    if (existing?.exact?.length) continue;
    const searchUrl = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(target.title.replace(/[™®]/g, ""))}&l=english&cc=US`;
    const candidates = (await json(searchUrl)).items || [];
    const exact = candidates.filter(item => normalize(item.name) === normalize(target.title));
    const row = { store: target.store, title: target.title, candidates: candidates.slice(0, 5).map(x => ({ id: x.id, title: x.name })), exact: [] };
    for (const item of exact) {
      const source = `https://store.steampowered.com/api/appdetails?appids=${item.id}&l=english&cc=us`;
      const data = (await json(source))[item.id]?.data;
      if (data) row.exact.push({ steamId: String(item.id), title: data.name, type: data.type,
        support: data.controller_support || (data.categories?.some(x => x.id === 18) ? "partial" : "unknown"),
        publishers: data.publishers || [], developers: data.developers || [], release: data.release_date,
        manual: data.manual_url || null, website: data.website || null, source });
    }
    if (existing) evidence.entries[evidence.entries.indexOf(existing)] = row;
    else evidence.entries.push(row);
    fs.writeFileSync(file, JSON.stringify(evidence, null, 2) + "\n");
    if (evidence.entries.length % 10 === 0) console.log(`Collected ${evidence.entries.length}/${targets.length}`);
  }
  console.log(`Saved ${evidence.entries.length} evidence records`);
}
main().catch(e => { console.error(e); process.exitCode = 1; });

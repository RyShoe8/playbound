"use strict";
// Deterministic compilation of reviewed identities/evidence. No network or DB writes.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../services/inputEngine");
const chart = require(path.join(root, "store-controller-coverage.json"));
const ea = require(path.join(root, "ea-controller-targets.json"));
const eaPopular = require(path.join(root, "ea-popular-controller-targets.json"));
const research = require(path.join(root, "controller-support-evidence.json"));
const apps = require(path.join(root, "controller-app-evidence.json"));
const overrides = require(path.join(root, "store-controller-recipes.json"));
const normalize = text => String(text || "").replace(/[™®]/g, "").normalize("NFKC").trim().toLowerCase();

function build() {
  const targets = [...chart.entries.map(entry => ({ ...entry, targetSet: `popular-${entry.store}-100` })),
    ...eaPopular.entries.map(entry => ({ ...entry, targetSet: "popular-ea-100" }))];
  // Retain previous exact identities as supplemental coverage, not ranked slots.
  for (const entry of ea.entries) {
    if (!targets.some(target => target.store === "ea" && normalize(target.title) === normalize(entry.title))) targets.push({ ...entry, store: "ea" });
  }
  const entries = targets.map(target => {
    const selected = overrides.find(row => (row.titles.some(title => normalize(title) === normalize(target.title)) ||
      (row.steamId && row.steamId === (target.steamId || (target.store === "steam" ? target.storeId : null)))) && (!row.stores || row.stores.includes(target.store)));
    const exact = research.entries.find(row => row.store === target.store && row.title === target.title)?.exact;
    const evidence = selected?.steamId ? apps.find(app => app.steamId === selected.steamId) : exact?.length === 1 ? exact[0] : null;
    const support = target.support && target.support !== "unknown" ? target.support : evidence?.support;
    const selector = target.store === "steam" ? { store: "steam", storeId: target.storeId } : target.store === "epic"
      ? { store: "epic", namespace: target.namespace, itemIds: target.itemIds, appNames: selected?.epicAppNames || [] }
      : { store: "ea", titles: [...new Set([target.title, ...(selected?.aliases || []), ...(selected?.legacy ? selected.titles : [])])] };
    const native = selected?.strategy === "native" || (support && support !== "unknown");
    const strategy = selected?.strategy || (native ? "native" : "keyboard_mouse");
    return {
      title: target.title, selector, strategy, ...(target.targetSet ? { targetSet: target.targetSet } : {}),
      assurance: strategy === "native" ? "publisher_declared" : strategy === "excluded" ? "not_a_game" : selected?.assurance || "starter",
      ...(strategy === "keyboard_mouse" ? { template: selected?.template || "cursor", keys: selected?.keys || {}, shortcuts: selected?.shortcuts || ["1", "2", "3", "4", "5", "6", "7", "8"] } : {}),
      ...(strategy === "native" ? { support: support && support !== "unknown" ? support : "declared" } : {}),
      notes: selected?.notes || (strategy === "native"
        ? "Uses the game's own PC controller layout. Existing bindings are preserved; menus or the store client may still require a mouse."
        : "Suggested cursor and shortcut layout, not a verified game-specific control scheme. Check the game's bindings before playing."),
      sources: [...new Set([...(selected?.sources || []), ...(evidence?.source ? [evidence.source] : []), target.source].filter(Boolean))],
    };
  });
  // Additional reviewed Origin-era releases are outside the current EA listing.
  for (const recipe of overrides.filter(row => row.legacy)) {
    const evidence = apps.find(app => app.steamId === recipe.steamId);
    for (const selector of [{ store: "ea", titles: recipe.titles }, ...(recipe.steamId ? [{ store: "steam", storeId: recipe.steamId }] : [])]) {
      if (entries.some(row => JSON.stringify(row.selector) === JSON.stringify(selector) || (selector.store === "ea" && row.selector.store === "ea" &&
        selector.titles.some(title => row.selector.titles.some(other => normalize(title) === normalize(other)))))) continue;
      const strategy = recipe.strategy || (evidence?.support && evidence.support !== "unknown" ? "native" : "keyboard_mouse");
      entries.push({ title: recipe.titles[0], selector, strategy, assurance: strategy === "native" ? "publisher_declared" : recipe.assurance || "starter",
        ...(strategy === "native" ? { support: evidence?.support && evidence.support !== "unknown" ? evidence.support : "declared" } : { template: recipe.template || "cursor", keys: recipe.keys || {}, shortcuts: recipe.shortcuts }),
        notes: recipe.notes || "Origin-era PC release. Suggested keyboard/mouse layout; compare with your game's bindings.",
        sources: [...new Set([...(recipe.sources || []), evidence?.source].filter(Boolean))] });
    }
  }
  return { schemaVersion: 1, rankingRetrievedAt: chart.retrievedAt, eaRetrievedAt: eaPopular.retrievedAt,
    scope: "100 popular games per store: Steam, Epic and EA. EA popularity uses Steam concurrency as a proxy. Ranking supplements are identified in the coverage snapshot. Previously covered EA releases are retained as extras. Starter layouts are not game-tested profiles. Bundles are excluded from gameplay support.", entries };
}
if (require.main === module) {
  const pack = build();
  fs.writeFileSync(path.join(root, "store-controller-pack.json"), JSON.stringify(pack, null, 2) + "\n");
  console.log(pack.entries.reduce((counts, row) => ({ ...counts, [row.strategy]: (counts[row.strategy] || 0) + 1 }), {}));
}
module.exports = { build };

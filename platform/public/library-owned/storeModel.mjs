/** Short store key used in the card's slug, so the Sources filter can match it. */
export function ownedStoreKey(store) {
  if (/^steam$/i.test(store)) return "steam";
  if (/^gog(?:\.com| galaxy)?$/i.test(store)) return "gog";
  if (/^epic(?: games(?: store)?)?$/i.test(store)) return "epic";
  if (/^(?:xbox(?: game pass)?|microsoft(?: store)?|windows store)$/i.test(store)) return "xbox";
  return store.toLowerCase().replace(/[^a-z0-9]+/g, "") || "store";
}

export function ownedStoreSlug(game) {
  return `custom-${ownedStoreKey(game.store)}-${game.id.replace(/[^A-Za-z0-9_.-]+/g, "_")}`;
}

// Scanner versions have used Epic's manifest AppName, a lower-case AppName,
// and CatalogItemId. Accept aliases only from a complete matching artifact.
export function storeProductIds(game) {
  const ids = [ownedStoreSlug(game)];
  if (ownedStoreKey(game.store) === "epic" && validArtifact(game)) {
    ids.push("custom-epic-" + game.id.toLowerCase(), "custom-epic-" + game.epicArtifact.split(":")[1]);
  }
  return [...new Set(ids)];
}

function validArtifact(game) {
  return /^[\w-][\w.-]{0,127}:[\w-][\w.-]{0,127}:[\w-][\w.-]{0,127}$/.test(game.epicArtifact)
    && game.epicArtifact.split(":")[2] === game.id;
}

export function ownedStoreActions(game) {
  const actions = [];
  if (/^steam$/i.test(game.store) && /^\d+$/.test(game.id)) actions.push(["Install via Steam", `steam://install/${game.id}`]);
  else if (ownedStoreKey(game.store)==="gog" && /^\d+$/.test(game.id)) actions.push(["Open in Galaxy", `goggalaxy://openGameView/${game.id}`]);
  if (ownedStoreKey(game.store)==="epic" && validArtifact(game)) {
    actions.push(["Install via Epic", "com.epicgames.launcher://apps/"+encodeURIComponent(game.epicArtifact)+"?action=installer"]);
  }
  if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(game.playniteId || "")) {
    actions.push(["Open in Playnite", `playnite://playbound-library/manage/${game.playniteId}`]);
  }
  return actions;
}

/** One entry per store game across every imported list, A–Z. */
export function uniqueOwnedStoreGames(libraries = []) {
  const unique = new Map();
  for (const library of libraries) for (const game of library.games || []) {
    if (!game?.store || !game.id || !game.title) continue;
    const key = JSON.stringify([ownedStoreKey(game.store), game.id]);
    const previous = unique.get(key);
    unique.set(key, { ...game, epicArtifact: game.epicArtifact || previous?.epicArtifact, playniteId: game.playniteId || previous?.playniteId, coverUrl: game.coverUrl || previous?.coverUrl });
  }
  return [...unique.values()].sort((a, b) => a.title.localeCompare(b.title) || a.store.localeCompare(b.store));
}

// Local installation aliases are already reconciled by the scanner. For
// ownership, do not trust two releases just because their titles match.
export function connectedStoreIndex(rows) {
  const owners=new Map(), catalog=new Map();
  for(const row of rows) {
    owners.set(row.slug,row.slug);
    for(const alias of row.sources||[])owners.set(alias,row.slug);
    if(row.steamAppId)owners.set("custom-steam-"+row.steamAppId,row.slug);
  }
  return game=>{
    const product=ownedStoreSlug(game);
    const slug=game.catalogSlug;
    const known=storeProductIds(game).map(id=>owners.get(id)).find(Boolean);
    const key=known || (slug && (owners.get(slug)||catalog.get(slug))) || product;
    if(slug)catalog.set(slug,key);
    owners.set(product,key);
    return key;
  };
}

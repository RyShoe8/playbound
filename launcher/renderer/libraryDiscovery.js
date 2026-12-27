// Setup and Import games share the same reviewed candidate IDs. A picked
// folder or account change invalidates them in both places at once.
export function createDiscovery(scan) {
  let recent;
  function clear() { recent = undefined; }
  function read(folder = false, refresh = false, progress) {
    if (!folder && recent && (recent.pending || (!refresh && recent.until > Date.now()))) {
      return recent.result;
    }
    const job = { pending:true };
    recent = job;
    job.result = scan(folder, progress).then(result => {
      job.pending = false;
      job.until = result?.error ? 0 : Date.now() + 60000;
      return result;
    }).catch(() => {
      if (recent === job) clear();
      return {error:"Couldn’t finish checking your game folders. Try scanning again."};
    });
    return job.result;
  }
  return {read, clear};
}

export const discovery = createDiscovery((folder, progress) =>
  window.playbound.scanLibraryCandidates(folder, progress));

export function reviewScan(scanned, installed, owned = []) {
  const ready = new Map((installed || []).filter(g => g.exe && !g.pending).map(g => [g.slug, g]));
  const knownProducts = new Set(owned.flatMap(g => g.products || []));
  for (const game of ready.values()) {
    knownProducts.add(game.slug);
    for (const alias of game.libraryAliases || []) knownProducts.add(alias);
    if (game.steamProgressId) knownProducts.add("custom-steam-" + game.steamProgressId);
  }
  const seen = new Set();
  const candidates = (Array.isArray(scanned) ? scanned : scanned?.games || []).filter(game => {
    if (!game?.slug || seen.has(game.slug)) return false;
    if (game.uninstalled && game.products?.some(key => knownProducts.has(key))) return false;
    seen.add(game.slug);
    const existing = ready.get(game.slug);
    const editions = existing?.installedEditions || existing?.editions || [];
    return !existing || game.editionSlugs?.some(slug => !editions.some(ed => ed.editionSlug === slug && ed.exe));
  });
  return {candidates, hasGames:!!(ready.size || knownProducts.size || scanned?.hasSaved)};
}

export function imported(scanned, result) {
  if (!scanned?.games) return;
  const done = new Set(result.added.map(game => game.slug));
  scanned.games = scanned.games.filter(game => !done.has(game.slug));
  if (result.localCount) scanned.hasSaved = true;
  if (result.syncing != null) scanned.syncing = result.syncing;
}

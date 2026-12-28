import { downloadSize } from "../downloadSize.mjs";
import { api, state, views, escapeHtml } from "../shared.js";
import { renderGamesView } from "./games.js";

export function editionBrowseEntries(editions = [], catalog = []) {
  // An official row is the game itself (its store release), which already has a game card.
  return editions.filter(ed => !ed.virtual && !String(ed.editionId || ed.id || "").startsWith("virtual:") &&
    ed.editionType !== "official" && ed.editionSlug !== "official").map(ed => {
    const parent = catalog.find(g => g.slug === ed.gameSlug);
    const editionParty = ed.editionParty ?? (ed.editionType === "private" ||
      (ed.features || []).some(f => /multi[-\s]?player/i.test(f)));
    return {
      ...parent,
      ...ed,
      linkedArt: ed.linkedArt,
      slug: ed.gameSlug + "/editions/" + ed.editionSlug,
      parentGameSlug: ed.gameSlug,
      parentGameTitle: ed.gameTitle || parent?.title,
      title: ed.editionName,
      blurb: ed.shortDescription,
      coverImage: ed.coverImage || ed.heroImage,
      editions: [],
      editionParty,
      multiplayer: editionParty,
      isMultiplayer: editionParty,
      browserPlayable: ed.installMethod === "browser",
      approxSize: downloadSize(ed.sizeMB),
    };
  });
}

api.renderEditionsView = async () => {
  views.editions.innerHTML = '<p class="view-sub">Loading editions…</p>';
  try {
    const [result, catalog] = await Promise.all([window.playbound.getEditions(), window.playbound.getCatalog()]);
    if (state.currentView !== "editions") return;
    await renderGamesView("editions", editionBrowseEntries(result?.editions, catalog));
  } catch (error) {
    views.editions.innerHTML = '<p role="alert" class="view-sub">Could not load editions: ' + escapeHtml(error.message) + '</p>';
  }
};

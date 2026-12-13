"use strict";

// Match the site redirects. Existing directories stay where the user installed them.
const aliases = {
  "deus-ex-goty-edition/playbound-hx-coop": "hx-coop",
  "deus-ex/playbound-hx-coop": "hx-coop",
  "dune-legacy/playbound-edition": "recommended-setup",
  "ground-control-2-operation-exodus/playbound-essentials": "gc2-essentials",
  "ground-control-anthology/playbound-connect": "online-lan",
  "heroes-of-might-and-magic-3-complete/playbound-hd-multiplayer": "hd-mod",
  "holocure/playbound": "multiplayer-mod",
  "stronghold-crusader-hd/ucp3-playbound": "ucp3",
  "the-ur-quan-masters/uqm-playbound-edition": "uqm-08"
};

function currentEditionSlug(game, slug) {
  return aliases[game + "/" + slug] || slug;
}

function migrateEditionAliases(state) {
  let changed = false;
  for (const [key, slug] of Object.entries(aliases)) {
    const [gameSlug, old] = key.split("/");
    const game = state[gameSlug];
    if (!game) continue;
    if (game.editions?.[old]) {
      if (game.editions[slug]) continue; // Preserve both installs if they coexist.
      game.editions[slug] = { ...game.editions[old], editionSlug: slug };
      delete game.editions[old];
      changed = true;
    }
    if (game.editionSlug === old) {
      game.editionSlug = slug;
      changed = true;
    }
  }
  return changed;
}

module.exports = { currentEditionSlug, migrateEditionAliases };

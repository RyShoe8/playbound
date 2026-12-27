"use strict";

// A local preference affects plain Play only. Explicit edition links,
// multiplayer joins and the other installations keep their own identities.
function primary(ready, preferred) {
  const pin = preferred && ready.find(entry =>
    !entry.pending && entry.editionSlug === preferred);
  return pin || ready[0];
}

function choose(game, edition, playable) {
  if (typeof edition !== "string" || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(edition) ||
      !Object.hasOwn(game.editions, edition)) throw Error("Choose an installed edition.");
  const target = game.editions[edition];
  if (!target || target.editionSlug !== edition || target.pending || !playable(target))
    throw Error("Finish installing this edition before selecting it.");
  return { ...game, preferredEditionSlug: edition };
}

module.exports = { primary, choose };

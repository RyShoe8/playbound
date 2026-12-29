import { accessPriceLabel, api, isGameDesktopCompatible, resizedImageUrl, state } from "./shared.js";
import { itemSupportsController } from "./controllerTag.js";
import { mountDiscoveryPick, pickReason } from "./library-owned/discoveryPick.mjs";

const panels = new WeakMap();

export function showDiscoveryPick(root, list, { scope, playing, groupSize, local }) {
  if (!root) return;
  let panel = panels.get(root);
  if (!panel) {
    panel = {};
    panel.picker = mountDiscoveryPick(root, {
      open: (game) =>
        game.editionSlug
          ? api.openEditionDetail(game.parentGameSlug, game.editionSlug)
          : api.openGameDetail(game.slug, state.currentView),
      reason(game) {
        const access = game.editionSlug
          ? "Check edition requirements"
          : accessPriceLabel(game.fromPriceCents, game.accessTier, game.priceSource);
        return pickReason(game, {
          groupSize: panel.groupSize,
          controller: itemSupportsController(game),
          local: panel.local,
          playing: panel.playing?.get(game.slug),
          access,
        });
      },
      art(game) {
        const sources = game.editionSlug
          ? [game.pickArt]
          : [game.baseHeroImage, game.screenshots?.[0], game.coverImage];
        const wide = game.linkedArt?.wide;
        const thumbnail = wide && resizedImageUrl(wide, 384, game.linkedArt);
        const cards = sources.filter(Boolean).map((src) => resizedImageUrl(src, 384));
        if (thumbnail && thumbnail !== wide) cards.unshift(thumbnail);
        return [...new Set(cards)];
      },
    });
    panels.set(root, panel);
  }
  Object.assign(panel, { playing, groupSize, local });
  // An old cached edition feed lacks visibility. Wait for the next refresh.
  const eligible = list.filter(
    (game) => (!game.editionSlug || game.pickEligible === true) && isGameDesktopCompatible(game),
  );
  panel.picker.update(eligible, JSON.stringify([state.accountState?.userId, state.discoveryMode, scope]));
}

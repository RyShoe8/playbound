import { fitEditionImage } from "./editionCard.js";
import { addCardInfo } from "./cardInfo.js";
import { uiIcon } from "./uiIcons.js";
import {partyAllowed,watchPartyAccess} from "./passAccess.mjs";
import { downloadSize } from "./downloadSize.mjs";
import { bindGamePartyButton } from "./gamePartyAction.js";
import {
  accessPriceLabel,
  api,
  escapeHtml,
  isGameDesktopCompatible,
  hasEditionDetail,
  saleBadgeHtml,
  saleSuffixHtml,
  prefetchGameDetail,
  prefetchModDetail,
  setStatus,
  state,
  resizedImageUrl,
} from "./shared.js";
import { itemSupportsController } from "./controllerTag.js";
import { catalogGameSupportsOnlineParty } from "./partyGameEligibility.js";
import { priceOrLibraryLabel, refreshLibraryMembership } from "./libraryMembership.js";

/** Matches the web card's separate Genre and Features rows. */
function categoryChipsHtml(item, { max = 3, controller = false } = {}) {
  const genres = [...new Set((item.genres || []).map((value) => String(value).trim()).filter(Boolean))].slice(0, max);
  const source = [...(item.features || []), ...(item.tags || [])].map((value) => String(value).trim());
  const has = (pattern) => source.some((value) => pattern.test(value));
  const features = [
    controller && "Controller",
    has(/^(multiplayer|online multiplayer|online co-op|dedicated servers|matchmaking|mmo|mmorpg|pvp|cross-play|crossplay)$/i) && "Online Multiplayer",
    has(/^(couch co-op|split-screen co-op|local co-op|local multiplayer|hotseat)$/i) && "Couch Co-Op",
    has(/^(mod support|mods|modding|workshop)$/i) && "Mods",
    has(/^(co-op|coop|cooperative|online co-op|local co-op|couch co-op|split-screen co-op)$/i) && "Co-Op",
  ].filter(Boolean);
  const row = (label, values) => values.length
    ? `<div class="card-category-row"><span class="card-category-label">${label}</span>${values.map((value) => `<span class="chip">${escapeHtml(value)}</span>`).join("")}</div>`
    : "";
  return genres.length || features.length
    ? `<div class="card-category-tags">${row("Genre", genres)}${row("Features", features)}</div>`
    : "";
}

/** Renders edition badges below tags if distinct community/remaster editions exist. */
function editionChipsHtml(game, { max = 3 } = {}) {
  const editions = Array.isArray(game.editions) ? game.editions.filter(e => e?.slug && hasEditionDetail(e)) : [];
  if (!editions.length) return "";
  const visible = editions.slice(0, max);
  const overflow = editions.length - max;
  return `<div class="card-editions">
    <span class="card-editions-label">Editions:</span>
    ${visible.map((e) => `<span class="chip edition-chip" data-edition-slug="${escapeHtml(e.slug)}" title="${escapeHtml(e.name || e.slug)}">${escapeHtml(e.name || e.slug)}</span>`).join("")}
    ${overflow > 0 ? `<span class="card-editions-overflow">+${overflow}</span>` : ""}
  </div>`;
}

const ICON_DOWNLOAD = uiIcon("download", "", 14);
const ICON_MONITOR_PLAY = uiIcon("monitorPlay", "", 14);

/**
 * `sizeLabel()` from the website's GameCard. The launcher catalog ships an
 * already-formatted `approxSize` ("~1.2 GB"), so the tilde is dropped to leave
 * the same string the site renders.
 */
function cardSizeLabel(game) {
  const raw = String(game.approxSize || "").trim();
  if (!raw || raw === "Browser") return "";
  return downloadSize(raw);
}

/**
 * Mirrors isBrowserGame() in platform/src/lib/gameLaunch.ts.
 *
 * This used to treat every `kind: "external"` entry as a browser game, but
 * external only means "PlayBound hands off rather than downloading" — which is
 * equally true of a live-service game that ships its own installer. Those were
 * getting a "Play" badge and no download size, hiding that some are very large.
 */
function isBrowserGame(game) {
  const methods = Array.isArray(game.launchMethods) ? game.launchMethods : [];
  return !methods.includes("install") && (game.browserPlayable || methods.includes("browser"));
}

/** Top-right badge: Play for browser titles, otherwise the download size. */
function launchBadgeHtml(game) {
  if (isBrowserGame(game)) {
    return `<span class="card-launch-badge card-launch-play">${ICON_MONITOR_PLAY} Play</span>`;
  }
  const label = cardSizeLabel(game);
  return `<span class="card-launch-badge">${ICON_DOWNLOAD}${label ? ` ${escapeHtml(label)}` : ""}</span>`;
}

function attachCardCover(art, coverUrl, linkedArt, edition) {
  const wide = linkedArt?.wide;
  const thumb = wide && resizedImageUrl(wide, 640, linkedArt);
  const primary = thumb && thumb !== wide ? thumb : edition && linkedArt?.logo;
  const useLinked = primary && primary !== resizedImageUrl(coverUrl);
  if (!coverUrl && !useLinked) return;
  const img = document.createElement("img");
  img.className = "card-cover";
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";

  // Resized through the site's optimizer; the original is the fallback if
  // that fails, then one delayed retry of the original.
  const resized = resizedImageUrl(coverUrl);
  let attempt = resized === coverUrl ? 1 : 0;
  let linked = useLinked;
  const loaded = () => {
    if (edition) fitEditionImage(img, linked && primary === linkedArt?.logo);
    img.classList.add("is-loaded");
  };
  img.addEventListener("load", loaded);
  img.addEventListener("error", () => {
    if (linked) {
      linked = false;
      if (resized) img.src = resized;
      else img.remove();
      return;
    }
    attempt += 1;
    if (attempt === 1) {
      img.src = coverUrl;
    } else if (attempt === 2) {
      setTimeout(() => {
        if (!img.isConnected) return;
        const separator = coverUrl.includes("?") ? "&" : "?";
        img.src = `${coverUrl}${separator}_r=${Date.now()}`;
      }, 1200);
    } else {
      img.remove();
    }
  });

  img.src = useLinked ? primary : resized;
  if (img.complete && img.naturalWidth > 0) loaded();
  art.appendChild(img);
}

/**
 * A card for one game, structured like the website's GameCard: portrait art
 * carrying the title, an incompatibility corner and a launch badge over it,
 * and a footer of category tags against the live player count.
 *
 * `playingNow` is optional and comes from one shared snapshot for the whole
 * view (see loadPlayingNowBySlug). When a slug is absent from that snapshot
 * the count is left out rather than shown as a misleading 0.
 */
// Keep the primary action reachable without swallowing keyboard events from nested controls.
function bindCardFocus(card, title) {
  card.tabIndex = 0;
  card.setAttribute("aria-label", title);
  card.addEventListener("keydown", (event) => {
    if (event.target !== card || event.repeat || event.key !== "Enter") return;
    event.preventDefault();
    card.click();
  });
}

export function createGameCard(game, playingNow) {
  const card = document.createElement("div");
  card.className = "game-card catalog-game-card";
  bindCardFocus(card, game.title);
  addCardInfo(card, { title: game.title, kind: game.shortLabel || (game.editionSlug ? "Edition" : "Game"),
    parent: game.parentGameTitle, about: game.blurb || game.tagline, year: game.releaseYear,
    platforms: game.platforms, genres: game.genres, features: game.features, playing: playingNow,
    maxPlayers: game.editionSlug ? undefined : game.maxPlayers, details: [game.approxSize] });

  const bgGrad =
    Array.isArray(game.art) && game.art.length >= 2
      ? `linear-gradient(135deg, ${game.art[0]}, ${game.art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;

  const art = document.createElement("div");
  art.className = "card-art";
  art.style.background = bgGrad;

  const fallback = document.createElement("span");
  fallback.className = "card-art-fallback";
  fallback.textContent = (game.title || "?").charAt(0);
  art.appendChild(fallback);

  attachCardCover(art, game.coverImage, game.linkedArt, !!game.editionSlug);

  // The site's GameArt renders the title over the bottom of the cover, which
  // is why the card body below carries no title of its own.
  const titleOverlay = document.createElement("div");
  titleOverlay.className = "card-art-title";
  titleOverlay.innerHTML = `<span class="card-title-text">${escapeHtml(game.title)}</span>${
    game.testing || game.status === "testing"
      ? `<span class="badge card-testing-badge">Testing</span>`
      : ""
  }`;
  art.appendChild(titleOverlay);

  if (state.compatibilityFilter === "all" && !isGameDesktopCompatible(game)) {
    const corner = document.createElement("span");
    corner.className = "card-incompatible-corner";
    corner.textContent = "Mobile Only";
    art.appendChild(corner);
  }

  const badge = document.createElement("div");
  badge.className = "card-launch-badge-slot";
  badge.innerHTML = launchBadgeHtml(game);
  art.appendChild(badge);

  const onSale = !game.multiPassExclusive && !game.editionSlug && saleBadgeHtml(game.salePercentOff) !== "";
  if (onSale) {
    const saleCorner = document.createElement("span");
    saleCorner.className = "card-sale-corner";
    saleCorner.innerHTML = saleBadgeHtml(game.salePercentOff, "sale-badge-lg");
    art.appendChild(saleCorner);
  }

  card.appendChild(art);

  const footer = document.createElement("div");
  footer.className = "card-meta";
  const price = game.multiPassExclusive ? "Exclusive" : game.editionSlug ? "" : accessPriceLabel(game.fromPriceCents, game.accessTier, game.priceSource);
  // Owned already: "In Library" rather than a price or "Free".
  const priceSlug = game.parentGameSlug || game.gameSlug || game.slug;
  const priceEdition = game.editionSlug || "";
  const priceText = priceOrLibraryLabel(price, priceSlug, priceEdition || null);
  void refreshLibraryMembership({ connected: Boolean(state.accountState?.connected) }).catch(() => {});
  // The price text sits in its own element so the library repaint
  // (libraryMembership.js) can swap it for "In Library" without losing the
  // sale markup; CSS hides the sale parts once the game is owned.
  const owned = priceText !== price;
  const priceAttrs = `data-price-slug="${escapeHtml(priceSlug)}" data-price-edition="${escapeHtml(priceEdition)}" data-price-label="${escapeHtml(price)}"`;
  const priceHtml = onSale
    ? `<p class="card-price card-price-sale"><span class="card-price sale-now${owned ? " card-price-in-library" : ""}" ${priceAttrs}>${escapeHtml(priceText)}</span><span class="sale-extra">${saleSuffixHtml(game.saleListPriceCents, game.salePercentOff)}</span></p>`
    : `<p class="card-price${owned ? " card-price-in-library" : ""}" ${priceAttrs}>${escapeHtml(priceText)}</p>`;
  footer.innerHTML = `
    <div class="card-meta-copy">
      ${game.editionSlug && game.shortLabel ? `<span class="pb-edition-id">${escapeHtml(game.shortLabel)}</span>` : ""}
      ${game.editionSlug && game.parentGameTitle ? `<p class="edition-base-title">${escapeHtml(game.parentGameTitle)}</p>` : ""}
      ${priceHtml}
      ${categoryChipsHtml(game, { controller: itemSupportsController(game) })}
      ${editionChipsHtml(game)}
    </div>
    ${
      typeof playingNow === "number"
        ? `<p class="card-playing"><span class="card-playing-dot"></span>${playingNow.toLocaleString()} playing</p>`
        : ""
    }
  `;
  card.appendChild(footer);

  const partyGame = game.editionSlug ? { ...game, slug: priceSlug } : game;
  if (game.partyLaunchable !== false && (game.editionSlug ? game.editionParty : catalogGameSupportsOnlineParty(game))) {
    const partyButton = document.createElement("button");
    partyButton.type = "button";
    partyButton.className = "catalog-party-button";
    if (state.accountState?.connected) {
      bindGamePartyButton(partyButton, {
        gameSlug: priceSlug, editionSlug: game.editionSlug, title: game.title, bridge: window.playbound,
        navigate: (_view, params) => api.openPartyHere(params.partyId), report: setStatus,
        refresh: () => api.refreshFriendsData?.(),
      });
    } else {
      partyButton.textContent = "Sign in to create a party";
      partyButton.addEventListener("click", (event) => {
        event.stopPropagation();
        api.navigateTo("friends");
      });
    }
    watchPartyAccess(partyButton,()=>partyAllowed(partyGame, state.accountState, state._installedGameSlugs?.has(priceSlug), game.editionSlug ? game : null));
    card.appendChild(partyButton);
  }

  card.addEventListener(
    "pointerenter",
    () => {
      api.prefetchView?.("gameDetail");
      if (!game.editionSlug) prefetchGameDetail(game.slug);
    },
    { once: true }
  );
  card.querySelectorAll(".edition-chip[data-edition-slug]").forEach((chip) => {
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      api.openEditionDetail?.(game.slug, chip.dataset.editionSlug);
    });
  });

  const parent = game.parentGameSlug || game.gameSlug;
  card.addEventListener("click", () => parent && game.editionSlug && hasEditionDetail(game)
    ? api.openEditionDetail?.(parent, game.editionSlug)
    : api.openGameDetail?.(parent || game.slug, state.currentView));
  return card;
}

/**
 * A card for one mod, structured in the standardized 3/4 portrait format
 * matching createGameCard and web's ModCard.
 */
export function createModCard(mod) {
  const card = document.createElement("div");
  card.className = "game-card mod-card";
  card.dataset.modSlug = mod.slug;
  bindCardFocus(card, mod.title || mod.name || mod.slug);

  const bgGrad =
    Array.isArray(mod.art) && mod.art.length >= 2
      ? `linear-gradient(135deg, ${mod.art[0]}, ${mod.art[1]})`
      : `linear-gradient(135deg, #312e81, #a78bfa)`;

  const art = document.createElement("div");
  art.className = "card-art";
  art.style.background = bgGrad;

  const fallback = document.createElement("span");
  fallback.className = "card-art-fallback";
  fallback.textContent = (mod.title || "?").charAt(0);
  art.appendChild(fallback);

  const coverUrl = mod.coverImage || mod.baseGameCoverImage || "";
  attachCardCover(art, coverUrl);

  const titleOverlay = document.createElement("div");
  titleOverlay.className = "card-art-title";
  titleOverlay.innerHTML = `<span class="card-title-text">${escapeHtml(mod.title)}</span>`;
  art.appendChild(titleOverlay);

  const badge = document.createElement("div");
  badge.className = "card-launch-badge-slot";
  const sizeLabel = String(mod.approxSize || "").replace(/^~\s*/, "");
  badge.innerHTML = `<span class="card-launch-badge">${ICON_DOWNLOAD}${sizeLabel ? ` ${escapeHtml(sizeLabel)}` : " Mod"}</span>`;
  art.appendChild(badge);

  card.appendChild(art);

  const body = document.createElement("div");
  body.className = "mod-card-body";

  const fixesText = mod.whatItChanges || mod.tagline || "";
  if (fixesText) {
    const fixesEl = document.createElement("p");
    fixesEl.className = "mod-fixes-text";
    fixesEl.textContent = fixesText;
    fixesEl.title = fixesText;
    body.appendChild(fixesEl);
  }

  const footer = document.createElement("div");
  footer.className = "card-meta";
  const baseTitle = mod.baseGameTitle
    || state.catalogCache.find(game => game.slug === mod.baseGameSlug)?.title
    || (mod.baseGameSlug || '').split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  const tags = baseTitle ? [`For ${baseTitle}`] : [];
  footer.innerHTML = `
    <div class="card-tags">${tags.map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join("")}</div>
  `;
  body.appendChild(footer);
  addCardInfo(card, { title: mod.title || mod.name || mod.slug, kind: "Mod", parent: baseTitle, about: fixesText, details: [sizeLabel] });
  card.appendChild(body);

  card.addEventListener(
    "pointerenter",
    () => {
      api.prefetchView?.("modDetail");
      prefetchModDetail(mod.slug);
    },
    { once: true }
  );
  card.addEventListener("click", () => api.openModDetail?.(mod.slug, state.currentView));
  return card;
}

function formatOfferExpiration(endDate) {
  if (!endDate) return null;
  const end = new Date(endDate);
  const diffMs = end.getTime() - Date.now();
  if (diffMs <= 0) return null;
  const diffHours = diffMs / (1000 * 60 * 60);
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffHours < 24) {
    const hours = Math.floor(diffHours);
    return hours <= 1 ? "Ends today" : `${hours}h left`;
  }
  if (diffDays < 2) return "Ends tomorrow";
  if (diffDays < 7) {
    return `Ends ${end.toLocaleDateString("en-US", { weekday: "short" })}`;
  }
  return `${Math.floor(diffDays)}d left`;
}

// Exported so the Game Deals view labels its store filter from the same map
// rather than keeping a second copy that can drift out of step with the badges
// on the cards right beside it.
export function storeDisplayName(store) {
  const names = {
    epic: "Epic Games",
    steam: "Steam",
    gog: "GOG",
    prime_gaming: "Prime Gaming",
    alienware_arena: "Alienware Arena",
  };
  return names[store] || store;
}

function offerTypeBadgeLabel(type, store) {
  if (type === "free_to_keep") return "FREE TO KEEP";
  if (type === "free_weekend") return "FREE WEEKEND";
  if (type === "free_trial") return "FREE TRIAL";
  if (type === "free_with_subscription") return store === "prime_gaming" ? "PRIME" : "SUBSCRIPTION";
  if (type === "free_to_keep" && store === "alienware_arena") return "FREE KEY";
  return "FREE";
}

export function createFreeOfferCard(offer) {
  const card = document.createElement("div");
  card.className = "game-card free-offer-card";

  const displayTitle =
    (offer.metadata && offer.metadata.title) || offer.unmatchedTitle || offer.externalId || "Free Game";
  const storeName = storeDisplayName(offer.store);
  const typeLabel = offerTypeBadgeLabel(offer.offerType, offer.store);
  const expiry = formatOfferExpiration(offer.endDate);
  addCardInfo(card, { title: displayTitle, kind: typeLabel, parent: storeName, genres: offer.genres, details: [expiry] });
  const keyCounts = offer.store === "alienware_arena" ? offer.metadata?.remainingKeysByRegion : null;
  const regions = [["US", "US"], ["CA", "CA"], ["GB", "UK"]].filter(([region]) => keyCounts &&
    Number.isSafeInteger(keyCounts[region]) && keyCounts[region] >= 0
  );

  const art = document.createElement("div");
  art.className = "card-art";
  art.style.background = `linear-gradient(135deg, #1e1b4b, #312e81)`;

  const fallback = document.createElement("span");
  fallback.className = "card-art-fallback";
  fallback.textContent = (displayTitle || "?").charAt(0);
  art.appendChild(fallback);

  attachCardCover(art, offer.coverImage);

  const titleOverlay = document.createElement("div");
  titleOverlay.className = "card-art-title";
  titleOverlay.innerHTML = `<span class="card-title-text">${escapeHtml(displayTitle)}</span>`;
  art.appendChild(titleOverlay);

  const storeBadge = document.createElement("div");
  storeBadge.className = "card-incompatible-corner";
  storeBadge.style.background = "rgba(0, 0, 0, 0.75)";
  storeBadge.textContent = storeName;
  art.appendChild(storeBadge);

  const badgeSlot = document.createElement("div");
  badgeSlot.className = "card-launch-badge-slot";
  badgeSlot.innerHTML = `<span class="card-launch-badge card-launch-play">${escapeHtml(typeLabel)}</span>`;
  art.appendChild(badgeSlot);

  card.appendChild(art);

  const footer = document.createElement("div");
  footer.className = "card-meta";
  footer.innerHTML = `
    <div class="card-tags">
      ${offer.retailPrice ? `<span class="chip" style="text-decoration: line-through; opacity: 0.6;">${escapeHtml(offer.retailPrice)}</span>` : ""}
      <span class="chip" style="color: var(--color-play, #34d27b); font-weight: 700;">FREE</span>
      ${expiry ? `<span class="chip">${uiIcon("clock")} ${escapeHtml(expiry)}</span>` : ""}
    </div>
    ${regions.length ? `
      <div class="free-offer-key-counts" aria-label="Alienware keys left by region; account tier restrictions may apply">
        <span class="free-offer-key-label">Keys left · account tier may apply</span>
        <div class="free-offer-key-tags">
          ${regions.map(([region, label]) =>
            `<span class="free-offer-key-tag">${label} <strong>${escapeHtml(keyCounts[region].toLocaleString())}</strong></span>`
          ).join("")}
        </div>
      </div>` : ""}
  `;
  card.appendChild(footer);

  card.addEventListener("click", () => {
    if (offer.gameSlug) {
      api.openGameDetail?.(offer.gameSlug, state.currentView);
    } else if (offer.claimUrl) {
      window.playbound.openExternal(offer.claimUrl);
    }
  });

  return card;
}

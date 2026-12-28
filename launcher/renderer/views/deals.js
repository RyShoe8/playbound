import { addCardInfo } from "../cardInfo.js";
import { uiIcon } from "../uiIcons.js";
import { enabled } from "../preview.js";
import { dealGenres, matchesDealFilters } from "../dealFilters.js";
import { createFreeOfferCard, storeDisplayName } from "../cards.js";
import {
  api,
  CACHE_TTL,
  cacheInvoke,
  cacheInvalidate,
  enhanceSelect,
  escapeHtml,
  markViewReady,
  state,
  views,
} from "../shared.js";

/**
 * Game Deals — free store giveaways and deep store discounts.
 *
 * Mirrors the website's /deals page, and reuses `createFreeOfferCard` for the
 * free half so a card only ever looks one way across the app. The discounted
 * half gets its own small builder rather than `createGameCard`: a game card is
 * built around install state and a Play button, which assumes PlayBound has
 * the game — most discounts here do not (`game.slug` is a rare bonus, not the
 * norm; see `storeDiscounts/service.ts` on the platform side). The two say
 * different things either way — a giveaway is a countdown, a discount is a
 * comparison.
 *
 * Both sections hide when empty rather than rendering an empty grid. Even
 * scanning the stores directly, a real 75%+ discount is not guaranteed on any
 * given day — that should still look deliberate, not broken.
 */


/** `599` → `"$5.99"`. Mirrors formatCents in platform/src/lib/deals.ts. */
function formatCents(cents, currency = "USD") {
  const n = Number(cents);
  if (!Number.isFinite(n)) return "";
  const symbol = currency === "USD" ? "$" : "";
  return `${symbol}${(n / 100).toFixed(2)}`;
}


function createDiscountCard(game) {
  const card = document.createElement("div");
  card.className = "game-card";

  const art = document.createElement("div");
  art.className = "card-art";
  const from = game.art?.from || "#1e1b4b";
  const to = game.art?.to || "#312e81";
  art.style.background = `linear-gradient(135deg, ${from}, ${to})`;

  const fallback = document.createElement("span");
  fallback.className = "card-art-fallback";
  fallback.textContent = (game.title || "?").charAt(0);
  art.appendChild(fallback);

  if (game.coverImage) {
    /*
     * A plain <img>, like every other cover in the launcher. No next/image and
     * no optimizer here, which is why the Amazon and Alienware covers that broke
     * on the website were always fine in the desktop app.
     */
    const img = document.createElement("img");
    img.className = "card-cover";
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("load", () => img.classList.add("is-loaded"));
    img.addEventListener("error", () => img.remove());
    img.src = game.coverImage;
    art.appendChild(img);
  }

  const titleOverlay = document.createElement("div");
  titleOverlay.className = "card-art-title";
  titleOverlay.innerHTML = `<span class="card-title-text">${escapeHtml(game.title || "")}</span>`;
  art.appendChild(titleOverlay);

  const pct = Number(game.percentOff);
  if (Number.isFinite(pct) && pct > 0) {
    const badge = document.createElement("div");
    badge.className = "deal-saving";
    badge.textContent = `${Math.floor(pct)}% off`;
    art.appendChild(badge);
  }

  card.appendChild(art);

  /*
   * Footer built from the same `card-meta` / `card-tags` / `chip` vocabulary as
   * createFreeOfferCard and createGameCard, so this needs no new CSS and cannot
   * drift visually from the cards beside it. The struck-through chip for the old
   * price is lifted straight from the free-offer card's retailPrice chip.
   */
  const footer = document.createElement("div");
  footer.className = "card-meta";
  const current = formatCents(game.currentPriceCents, game.currency);
  const regular = formatCents(game.regularPriceCents, game.currency);
  addCardInfo(card, { title: game.title, kind: "Game deal", parent: game.storeName,
    genres: game.genres, details: [current, pct > 0 && pct + "% off"] });
  footer.innerHTML = `
    <div class="card-tags">
      ${
        regular
          ? `<span class="chip" style="text-decoration: line-through; opacity: 0.6;">${escapeHtml(regular)}</span>`
          : ""
      }
      <span class="chip" style="color: var(--color-play, #34d27b); font-weight: 700;">${escapeHtml(current)}</span>
      ${game.storeName ? `<span class="chip">${escapeHtml(game.storeName)}</span>` : ""}
    </div>
  `;
  card.appendChild(footer);

  /*
   * Whole-card click opens the store, not a PlayBound detail view — unlike
   * createGameCard's cards, most of these have no PlayBound page to open
   * (game.slug is null for a store-wide find; see the module doc). Prefer the
   * store link, same as createFreeOfferCard's claimUrl-first handling; only
   * fall back to the detail view on the rare row where a catalog match exists
   * and, somehow, no store link came through.
   */
  card.addEventListener("click", () => {
    if (game.storeUrl) {
      window.playbound.openExternal?.(game.storeUrl, { skipUtm: true });
    } else if (game.slug) {
      api.openGameDetail?.(game.slug, state.currentView);
    }
  });

  return card;
}

/**
 * Filter state for the view, reset on each open.
 *
 * Deliberately module-local rather than in `state`: unlike the Games view's
 * filters, nobody expects a deals filter to persist across a session, and a
 * remembered "Steam only" would quietly hide a new Epic giveaway next launch.
 */
let current = { kind: "all", content: "all", store: "all", genre: "all", freeOffers: [], discounted: [] };

/**
 * Stores present in the data, for the filter row.
 *
 * Mirrors dealStoreKey in platform/src/lib/deals.ts: free offers carry a store
 * slug, discounts carry a normalised `storeKey` from the API, and both land in
 * one bucket so a GOG giveaway and a GOG discount filter together. Built from
 * what is actually loaded, because offering a filter that can only return
 * nothing is worse than not offering it.
 */
function storeOptions(freeOffers, discounted) {
  const seen = new Map();
  for (const o of freeOffers) {
    if (o.store && !seen.has(o.store)) seen.set(o.store, storeDisplayName(o.store));
  }
  for (const g of discounted) {
    if (g.storeKey && !seen.has(g.storeKey)) seen.set(g.storeKey, g.storeName || g.storeKey);
  }
  return [...seen.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function chipsHtml(options, activeValue, attr) {
  return options
    .map(
      (o) =>
        `<button type="button" class="filter-chip ${o.key === activeValue ? "active" : ""}" data-${attr}="${escapeHtml(o.key)}">${escapeHtml(o.label)}</button>`
    )
    .join("");
}

function paintDeals() {
  const { kind, content, store, genre, freeOffers, discounted } = current;

  const visibleFree =
    kind === "discounted"
      ? []
      : freeOffers.filter((o) => matchesDealFilters(o, store, genre, content));
  const visibleDiscounted =
    kind === "free" ? [] : discounted.filter((g) => matchesDealFilters(g, store, genre, content));

  const discountSection = document.getElementById("deals-discount-section");
  const freeSection = document.getElementById("deals-free-section");
  const discountGrid = document.getElementById("deals-discount-grid");
  const freeGrid = document.getElementById("deals-free-grid");

  if (discountGrid) discountGrid.replaceChildren(...visibleDiscounted.map(createDiscountCard));
  if (freeGrid) freeGrid.replaceChildren(...visibleFree.map(createFreeOfferCard));

  // Hide the whole section, heading included. An empty grid under "Free right
  // now" reads as "there is nothing" when the truth is "you filtered it out".
  discountSection?.classList.toggle("hidden", visibleDiscounted.length === 0);
  freeSection?.classList.toggle("hidden", visibleFree.length === 0);

  const status = document.getElementById("deals-status");
  if (!status) return;
  if (visibleFree.length > 0 || visibleDiscounted.length > 0) {
    status.classList.add("hidden");
    return;
  }
  status.classList.remove("hidden");
  if (freeOffers.length === 0 && discounted.length === 0) {
    /*
     * "Could not load" and "nothing is on offer" are different facts and the
     * player deserves to know which one they are looking at — the first is
     * worth retrying, the second is not.
     */
    status.textContent =
      current.ok === false
        ? "Could not reach PlayBound to load deals. Check your connection and try again."
        : "No free giveaways or discounts right now. Check back soon.";
  } else {
    status.textContent = "Nothing matches those filters. Try All deals, All types, All stores, and All genres.";
  }
}

function syncFilterChips() {
  const kindHost = document.getElementById("deals-kind-chips");
  const storeRow = document.getElementById("deals-store-row");
  const storeHost = document.getElementById("deals-store-chips");
  if (!kindHost || !storeHost || !storeRow) return;

  const { freeOffers, discounted } = current;
  // Counts follow the other filters, so a chip never promises what it won't show.
  const count = (list) => list.filter((d) => matchesDealFilters(d, current.store, current.genre, current.content)).length;
  kindHost.innerHTML = chipsHtml(
    [
      { key: "all", label: "All deals" },
      { key: "free", label: `Free (${count(freeOffers)})` },
      { key: "discounted", label: `75% off or more (${count(discounted)})` },
    ],
    current.kind,
    "kind"
  );

  const contentHost = document.getElementById("deals-content-chips");
  if (contentHost) {
    contentHost.innerHTML = chipsHtml(
      [
        { key: "all", label: "All" },
        { key: "game", label: "Games" },
        { key: "soundtrack", label: "Soundtracks" },
        { key: "dlc", label: "DLC" },
      ],
      current.content,
      "content"
    );
    contentHost.querySelectorAll("[data-content]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.content = btn.dataset.content;
        syncFilterChips();
        paintDeals();
      });
    });
  }

  const options = storeOptions(freeOffers, discounted);
  // One store is not a choice; hide the row rather than show a single chip.
  storeRow.classList.toggle("hidden", options.length <= 1);
  if (enabled("catalog")) {
    for (const [key,host,choices] of [["store",storeHost,options],["genre",document.getElementById("deals-genre-chips"),dealGenres([...freeOffers,...discounted])]]) {
      if (host.querySelector("select")) continue;
      const select=document.createElement("select");
      select.className="input-text";
      select.setAttribute("aria-label",key==="store"?"Deal store":"Deal genre");
      select.add(new Option(key==="store"?"All stores":"All genres","all"));
      for(const choice of choices) select.add(new Option(choice.label,choice.key));
      select.onchange=()=>{current[key]=select.value;syncFilterChips();paintDeals();};
      host.append(select);
      enhanceSelect(select);
    }
  } else {
  storeHost.innerHTML = chipsHtml(
    [{ key: "all", label: "All stores" }, ...options],
    current.store,
    "store"
  );

  const genreHost = document.getElementById("deals-genre-chips");
  if (genreHost) {
    genreHost.innerHTML = chipsHtml(
      [{ key: "all", label: "All genres" }, ...dealGenres([...freeOffers, ...discounted])],
      current.genre,
      "genre"
    );
    genreHost.querySelectorAll("[data-genre]").forEach((btn) => {
      btn.addEventListener("click", () => {
        current.genre = btn.dataset.genre;
        syncFilterChips();
        paintDeals();
      });
    });
  }

  }

  kindHost.querySelectorAll("[data-kind]").forEach((btn) => {
    btn.addEventListener("click", () => {
      current.kind = btn.dataset.kind;
      syncFilterChips();
      paintDeals();
    });
  });
  storeHost.querySelectorAll("[data-store]").forEach((btn) => {
    btn.addEventListener("click", () => {
      current.store = btn.dataset.store;
      syncFilterChips();
      paintDeals();
    });
  });
}

async function renderDealsView() {
  const container = views.deals;
  if (!container) return;

  container.innerHTML = `
    <div class="gear-header-row">
      <div class="gear-header-copy">
        <h1 class="view-title">Game Deals</h1>
        <p class="view-sub">
          Free giveaways and games at least 75% off.
        </p>
      </div>
    </div>
    <div class="games-filter-card">
      <div class="games-filter-row">
        <span class="games-filter-label">Show:</span>
        <div class="search-chips-wrap" id="deals-kind-chips"></div>
      </div>
      <div class="games-filter-row">
        <span class="games-filter-label">Type:</span>
        <div class="search-chips-wrap" id="deals-content-chips"></div>
      </div>
      <div class="games-filter-row hidden" id="deals-store-row">
        <span class="games-filter-label">Store:</span>
        <div class="search-chips-wrap" id="deals-store-chips"></div>
      </div>
    </div>
    <div class="games-filter-card">
      <div class="games-filter-row">
        <span class="games-filter-label">Genre:</span>
        <div class="search-chips-wrap" id="deals-genre-chips"></div>
      </div>
    </div>
    <div id="deals-status" class="view-sub" style="padding: 24px 0;">Loading deals…</div>
    <section id="deals-discount-section" class="hidden">
      <div class="section-header"><span>${uiIcon("deals")} On sale now</span></div>
      <div id="deals-discount-grid" class="game-grid"></div>
    </section>
    <section id="deals-free-section" class="hidden">
      <div class="section-header"><span>${uiIcon("gift")} Free right now</span></div>
      <div id="deals-free-grid" class="game-grid"></div>
    </section>
    <section class="site-panel site-pad" style="margin-top:24px">
      <h2>How we find deals</h2>
      <p class="view-sub" style="max-width:75ch;line-height:1.6">We check the stores for free giveaways and games that are at least 75% off. Some days the list is short. A game can land here before anyone at PlayBound has tried it, so check the reviews before you grab a game.</p>
      <button class="btn-secondary" id="deals-standards">How we choose games to recommend</button>
    </section>
  `;
  container.querySelector("#deals-standards").onclick = () => window.playbound.openExternal("https://playbound.club/standards");

  if (enabled("catalog")) {
    const [bar,extra]=container.querySelectorAll(".games-filter-card");
    bar.append(...extra.children);
    extra.remove();
    bar.classList.add("pb-deal-filters");

  }
  markViewReady(container);

  const res = (await cacheInvoke("deals", CACHE_TTL.deals, () =>
    window.playbound.getDeals?.()
  ).catch(() => ({ok:false}))) || {ok:false};
  if (res.ok === false) cacheInvalidate("deals");

  current = {
    // Filters reset on open; see the note on `current` above.
    kind: "all",
    content: "all",
    store: "all",
    genre: "all",
    ok: res.ok,
    freeOffers: Array.isArray(res.freeOffers) ? res.freeOffers : [],
    discounted: Array.isArray(res.discounted) ? res.discounted : [],
  };

  syncFilterChips();
  paintDeals();
  const retry = document.createElement('button');
  retry.className = 'btn-secondary btn-sm';
  retry.textContent = 'Refresh deals';
  retry.addEventListener('click', () => { cacheInvalidate('deals'); void renderDealsView(); });
  container.querySelector('.gear-header-row').append(retry);
}

api.renderDealsView = renderDealsView;

export { renderDealsView };

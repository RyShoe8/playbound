import { cardInfo } from "./library-owned/cardInfo.mjs";
import { uiIcon } from "./uiIcons.js";
import { addRowNavigation } from "./cardRow.js";
import { enabled } from "./preview.js";
import { navIconSvg } from "./navIcons.js";
import { mountPlayTogether } from "./playTogether.js";
import { createFreeOfferCard, createGameCard, createModCard } from './cards.js';
import { api, CACHE_TTL, cacheInvoke, cacheInvalidate, escapeHtml, filterCatalogGames, isEditionDesktopCompatible, isModDesktopCompatible, hasEditionDetail, isMacOS, markViewReady, state, views } from './shared.js';
import { diversifyOffers, homepageSelections } from './siteLayout.js';

const section = (id, title, view) => `<section><div class="section-header"><h2>${title}</h2><button class="site-text-link" data-home-view="${view}">See all →</button></div><div class="game-grid" id="${id}-grid"></div></section>`;
let playPanel;
let featuredLocal=false;
async function localHome(current, catalogReady){
  const installed=await cacheInvoke("installed",CACHE_TTL.installed,()=>window.playbound.getInstalled());
  if(current!==generation)return;
  const recent=installed.filter(g=>!g.pending&&Date.parse(g.lastPlayed)).sort((a,b)=>Date.parse(b.lastPlayed)-Date.parse(a.lastPlayed)).slice(0,9);
  const rail=document.getElementById("pb-recent");
  if (!recent.length) {
    rail.hidden = true;
    rail.replaceChildren();
    return;
  }
  // The full library includes device setup, import and management code.
  // Only a recent install needs its play actions on Home.
  const { libraryShortcuts, recentArt } = await import("./views/library.js");
  if (current !== generation || !rail.isConnected) return;
  const [art,entries]=await Promise.all([recentArt(recent, 640),catalogReady]);
  if(current!==generation || !rail.isConnected)return;
  featuredLocal=true;
  const catalog=new Map((entries.length ? entries : Array.isArray(state.catalogCache) ? state.catalogCache : []).map(g=>[g.slug,g]));
  const feature=document.getElementById("home-feature");
  feature.setAttribute("aria-label","Jump right in");
  let selected,delay;
  function show(game,b){
    if(selected===b)return;
    selected?.setAttribute("aria-pressed","false");selected=b;b.setAttribute("aria-pressed","true");
    const entry=catalog.get(game.slug);
    feature.replaceChildren();
    art(feature,game,entry,true);
    const copy=document.createElement("div");copy.className="site-feature-copy";
    copy.innerHTML='<p class="site-eyebrow">Jump right in</p><h2>'+escapeHtml(game.title||game.slug)+'</h2><p>Last played '+escapeHtml(new Date(game.lastPlayed).toLocaleDateString())+'</p>';
    copy.querySelector("h2").title=game.title || game.slug;
    if(enabled("catalog") && entry?.blurb){
      const text=document.createElement("p");text.className="pb-last-blurb";text.textContent=entry.blurb;
      copy.querySelector("h2").after(text);
    }
    copy.append(libraryShortcuts(game,entry));feature.append(copy);
  }
  // Keep the current row scrollable until a background refresh is ready.
  const cards = document.createDocumentFragment();
  for(const game of recent){
    const b=document.createElement("button");b.type="button";
    const entry = catalog.get(game.slug);
    b.dataset.pbInfo = cardInfo({ title: game.title, kind: "Recently played", about: entry?.blurb,
      genres: entry?.genres, platforms: entry?.platforms, details: ["Last played " + new Date(game.lastPlayed).toLocaleDateString()] });
    art(b,game,catalog.get(game.slug));
    const name=document.createElement("span");name.textContent=game.title;b.append(name);
    b.onclick=()=>show(game,b);
    for(const e of ["focus","pointerenter"])b.addEventListener(e,()=>{clearTimeout(delay);delay=setTimeout(()=>{if(b.isConnected)show(game,b);},180);});
    b.onpointerleave=b.onblur=()=>clearTimeout(delay);
    cards.append(b);
    if(!selected)show(game,b);
  }
  rail.replaceChildren(cards);
  rail.hidden = false;
}
let generation = 0;
let greetingStart = null;
function ensureHomeShell() {
  if (views.home.querySelector('.site-home-layout')) return;
  views.home.innerHTML = `<div class="site-page-heading"><p class="site-eyebrow">YOUR GAMEROOM</p><h1 class="view-title">Good to see you, Commander</h1><p class="view-sub">Great games, Good Company. One place to play.</p></div>
    <div class="site-home-layout"><div class="site-main-stack">
    <section id="home-feature" class="site-home-feature" aria-label="Latest released game">Loading your next game…</section>
    <div class="pb-recent-row">
      <div class="section-header pb-row-optional"><h2>Recently played</h2></div>
      <div id="pb-recent" hidden></div>
    </div>
    ${section('home-popular', 'Most Popular', 'games')}
    <section><div class="section-header"><h2>Up next</h2><button class="site-text-link" data-home-view="events">Full schedule →</button></div><div id="home-next-night" class="site-panel site-pad"></div></section>
    ${section('home-free', 'Free games this week', 'deals')}
    ${section('home-newest', 'Newest Games', 'games')}
    ${section('home-editions', 'Newest Editions', 'games')}
    ${section('home-mods', 'Newest Mods', 'mods')}
    </div><aside class="site-home-rail">
    <div id="home-availability"></div>
    <section class="site-panel site-pad site-friend-view">
      <h2>${navIconSvg("friendView")}Friend View</h2>
      <p>See who’s free and invite friends without leaving your game.</p>
      <div class="site-friend-actions">
        <button type="button" class="btn-primary" id="home-friend-size">Open Friend View</button>
        <small>In-game overlay <kbd>${isMacOS() ? "⌘" : "Ctrl"}+P</kbd></small>
      </div>
    </section>
    <section class="site-panel site-pad"><h2>Discover more</h2><nav class="site-rail-links"><button data-home-view="deals">Free games & deals →</button><button data-home-view="multiplayer">Community servers →</button><button data-home-view="couch">Controller setup →</button></nav></section>
    </aside></div>`;
  if(enabled("catalog")){
    const find = selector=>views.home.querySelector(selector);
    const layout=find(".site-home-layout"), feed=find(".site-main-stack");
    const lead=document.createElement("div");
    lead.className="pb-home-lead";
    lead.append(find("#home-feature"),find("#home-availability"));
    const actions=document.createElement("div");
    actions.className="pb-home-links pb-browse-links";
    actions.innerHTML='<button data-home-view="deals">'+navIconSvg("deals")+'Game deals</button><button data-week>'+navIconSvg("events")+'This week</button>';
    actions.querySelector("[data-week]").onclick=()=>find("#home-free-grid").closest("section").scrollIntoView({block:"start"});
    layout.before(lead,actions,find(".pb-recent-row"));
    find(".site-page-heading .site-eyebrow").remove();
    find(".site-page-heading .view-sub").textContent="Pick up where you left off or find someone to play with.";
    find("#home-popular-grid").closest("section").querySelector("h2").textContent="Most Popular";
    find("#home-next-night").closest("section").querySelector("h2").textContent="Up next";
    feed.append(find(".site-home-rail"));
  }
  const recent = views.home.querySelector("#pb-recent");
  addRowNavigation(recent, recent.previousElementSibling, "recently played games");
  for (const name of ["free", "newest", "editions", "mods"]) {
    const row = views.home.querySelector("#home-" + name + "-grid");
    const header = row.previousElementSibling;
    row.classList.add("home-card-row");
    addRowNavigation(row, header, header.querySelector("h2").textContent);
  }
  document.getElementById('home-friend-size').onclick = () => window.playbound.setFriendSize(true);
  views.home.querySelectorAll('[data-home-view]').forEach(button => button.addEventListener('click', () => api.navigateTo?.(button.dataset.homeView)));
}
function paintFeature(game) {
  if(featuredLocal)return;
  const host = document.getElementById('home-feature'); host.replaceChildren();
  if (!game) { host.innerHTML = '<h2>Find your next game</h2><p>Explore the Games tab to discover something new.</p>'; return; }
  if (game.linkedArt?.wide || game.coverImage) {
    const image = document.createElement('img');
    image.alt = '';
    image.className = 'site-feature-art';
    image.onerror = () => {
      image.onerror = null;
      if (game.coverImage && game.linkedArt?.wide) image.src = game.coverImage;
      else image.remove();
    };
    image.src = game.linkedArt?.wide || game.coverImage;
    host.append(image);
  }
  const copy = document.createElement('div'); copy.className = 'site-feature-copy';
  copy.innerHTML = `<p class="site-eyebrow">Latest release</p><h2>${escapeHtml(game.title)}</h2><p>${escapeHtml(game.tagline || game.blurb || game.description || '')}</p><button class="btn-primary">Explore game →</button>`;
  copy.querySelector('button').addEventListener('click', () => api.openGameDetail?.(game.slug, 'home')); host.append(copy);
}
const calendarIcon = uiIcon("events");
const playersIcon = uiIcon("friends");
const gamepadIcon = uiIcon("games");
function paintUpcoming(events, catalog) {
  const night = events.find(event => ["tournament","campaign"].includes(event.eventType) && !['cancelled', 'completed'].includes(event.status));
  const host = document.getElementById('home-next-night');
  host.className = night ? '' : 'site-panel site-pad';
  if (!night) {
    host.innerHTML = '<h3>Start a tournament</h3><p>Gather your friends around a game you love.</p><button class="btn-primary">Create event</button>';
    host.querySelector('button').addEventListener('click', async () => {
      await api.navigateTo('events');
      document.getElementById('btn-create-event')?.click();
    });
    return;
  }
  const start = new Date(night.startsAt);
  const end = night.endsAt ? new Date(night.endsAt) : null;
  const date = start.toLocaleDateString(undefined, {weekday:'long',month:'long',day:'numeric'});
  const timeOptions = {hour:'numeric',minute:'2-digit'};
  const when = end && !Number.isNaN(end.getTime())
    ? `${date} · ${start.toLocaleTimeString(undefined,timeOptions)} – ${end.toLocaleTimeString(undefined,{...timeOptions,timeZoneName:'short'})}`
    : `${date} · ${start.toLocaleTimeString(undefined,{...timeOptions,timeZoneName:'short'})}`;
  const gameTitle = catalog.find(game => game.slug === night.gameSlug)?.title || night.gameSlug;
  const badges = `${night.status === 'live' ? '<span class="site-night-live">● Live now</span>' : ''}<span class="site-night-type">${gamepadIcon} ${night.eventType === "campaign" ? "Campaign" : "Tournament"}</span>${night.featured ? '<span class="site-night-featured">Featured</span>' : ''}`;
  host.innerHTML = `<a class="site-night-card" href="#event-${escapeHtml(night.id)}">
    ${night.coverImage ? `<div class="site-night-art"><img src="${escapeHtml(night.coverImage)}" alt="${escapeHtml(night.title)} event cover image" loading="lazy"><div class="site-night-gradient"></div><div class="site-night-badges">${badges}</div></div>` : `<div class="site-night-no-cover"><div class="site-night-badges">${badges}</div></div>`}
    <div class="site-night-body"><p class="site-night-title">${escapeHtml(night.title)}</p>
      ${gameTitle ? `<p class="site-night-game">${escapeHtml(gameTitle)}</p>` : ''}
      <p class="site-night-when">${calendarIcon}<span>${escapeHtml(when)}</span></p>
      <p class="site-night-description">${escapeHtml(night.description || '')}</p>
      <div class="site-night-footer"><span>${playersIcon}${Number(night.counts?.going || 0)} going${night.maxParticipants ? ` / ${Number(night.maxParticipants)}` : ''}</span><span class="site-night-details">View details →</span></div>
    </div></a>`;
  host.querySelector('a').addEventListener('click', event => { event.preventDefault(); api.openEventDetail?.(night.id, 'home'); });
}
// Older home feeds can still contain a synthesized base edition. Use the
// normal game card for it, including the same click target and library state.
export function homeEditionCard({ game, edition }) {
  if (!hasEditionDetail(edition)) return createGameCard(game);
  return createGameCard({
    ...game,
    parentGameSlug: game.slug,
    parentGameTitle: game.title,
    editionSlug: edition.slug,
    shortLabel: edition.shortLabel,
    blurb: edition.shortDescription,
    tagline: edition.shortDescription,
    features: edition.features?.length ? edition.features : game.features,
    platforms: edition.platforms?.length ? edition.platforms : game.platforms,
    approxSize: edition.approxSize,
    releaseYear: edition.releaseYear,
    linkedArt: edition.linkedArt,
    title: edition.name || game.title,
    coverImage: edition.coverImage || edition.branding?.heroImage || game.coverImage,
    editions: [],
  });
}

let feedRetried = false;
/**
 * The parts of home that depend on who is signed in. Home can paint before the
 * saved session resolves, and then is not repainted, so this also runs whenever
 * the account changes.
 */
function syncHomeAccount() {
  const connected = Boolean(state.accountState?.connected);
  const username = connected ? state.accountState.username : null;
  const heading=views.home?.querySelector(".site-page-heading h1");
  const label=username ? "Welcome back, "+username : "Good to see you, Commander";
  if(heading && heading.getAttribute("aria-label")!==label){
    heading.classList.add("pb-welcome");
    heading.setAttribute("aria-label",label);
    heading.replaceChildren(...Array.from(label,(character,i)=>{
      const letter=document.createElement("span");
      letter.setAttribute("aria-hidden","true");
      letter.style.animationDelay=Math.min(i*42,1600)+"ms";
      letter.textContent=character;
      return letter;
    }));
    // A name that arrives late joins the running animation, or shows at once
    // when it has finished. Replaying it looked like a glitch.
    if(greetingStart!==null){
      for(const animation of heading.getAnimations?.({subtree:true}) || [])animation.startTime=greetingStart;
    }else heading.addEventListener("animationstart",event=>{
      if(event.target===heading.firstElementChild)
        greetingStart=event.target.getAnimations()[0]?.startTime ?? document.timeline.currentTime;
    });
  }
  const availabilityHost = document.getElementById('home-availability');
  if (!availabilityHost) return;
  const owner = connected ? username || 'account' : '';
  if (availabilityHost.dataset.owner !== owner) {
    playPanel?.destroy?.();
    availabilityHost.dataset.owner = owner;
    availabilityHost.replaceChildren();
    if (owner) {
      const panel = document.createElement('div');
      availabilityHost.appendChild(panel);
      playPanel=mountPlayTogether(panel);
    } else {
      availabilityHost.innerHTML = '<section class="site-panel site-pad"><h2>Play together</h2><p>Find friends who are free and invite them to play.</p><div class="site-rail-links"><button data-start-party>Start a Party →</button></div><button class="btn-primary" data-sign-in>Sign in to share availability</button></section>';
      availabilityHost.querySelector('[data-start-party]').addEventListener('click', () => api.navigateTo?.('multiplayer'));
      availabilityHost.querySelector('[data-sign-in]').addEventListener('click', () => window.playbound.signIn());
    }
  }
}
api.syncHomeAccount = syncHomeAccount;
async function loadHome(updatedCatalog) {
  const current = ++generation;
  featuredLocal=false;
  let initialSelection;
  syncHomeAccount();
  // Catalog updates already contain the fresh list. Reading the renderer cache
  // here could repaint the bundled catalog over a successful background sync.
  const catalogRequest = Array.isArray(updatedCatalog)
    ? Promise.resolve(updatedCatalog)
    : window.playbound.getCatalog();
  // Paint native catalog immediately; slower editorial/network sections fill in later.
  const catalogReady = Promise.resolve(catalogRequest)
    .then(raw => filterCatalogGames(Array.isArray(raw) ? raw : raw?.games || []))
    .catch(() => []);
  void localHome(current,catalogReady).catch(()=>{});
  void catalogReady.then(catalog => {
    if (current !== generation || !views.home.querySelector('.site-home-layout')) return;
    const selected = homepageSelections(catalog, null);
    initialSelection = selected;
    paintFeature(selected.released[0]);
    paint('home-newest', selected.newest.map(game => createGameCard(game)));
    document.getElementById('home-popular-grid').innerHTML = '<p class="view-sub">Loading the most popular games…</p>';
  }).catch(() => {});
  const stillHere = () => current === generation && views.home.querySelector('.site-home-layout');
  // Each section paints the moment its own data arrives. They used to wait on one
  // Promise.allSettled, so the slowest request (events, offers, friends, or the
  // editorial feed with its retry) held back every other section.
  const feedRequest = cacheInvoke('siteHome', 300000, async () => {
    const feed = await window.playbound.getHomeFeed?.();
    if (!feed || !Array.isArray(feed.released)) throw new Error('Homepage feed unavailable');
    return feed;
  });
  const eventsRequest = cacheInvoke('events', CACHE_TTL.events, () => window.playbound.getEvents?.());
  const offersRequest = cacheInvoke('freeOffers', CACHE_TTL.freeOffers, () => window.playbound.getFreeOffers?.());
  const settled = request => Promise.resolve(request).then(value => value ?? null, () => null);
  const paint = (id, cards, feedFailed = false) => {
    const grid = document.getElementById(`${id}-grid`); grid.replaceChildren(...cards);
    if (!cards.length) {
      const message = document.createElement('p'); message.className = 'view-sub';
      message.textContent = feedFailed ? 'Could not load this section.' : 'Nothing available right now. Check back soon.'; grid.append(message);
      if (feedFailed) {
        const retry = document.createElement('button'); retry.className = 'btn-secondary btn-sm'; retry.textContent = 'Try again';
        retry.addEventListener('click', () => { cacheInvalidate('siteHome'); void loadHome(); }); grid.append(retry);
      }
    }
  };
  const sections = [
    settled(offersRequest).then(offers => { if (stillHere()) paint('home-free', diversifyOffers(offers?.offers || [], 8).map(createFreeOfferCard)); }),
    Promise.all([catalogReady, settled(eventsRequest)]).then(([catalog, events]) => { if (stillHere()) paintUpcoming(events?.events || [], catalog); }),
    Promise.all([catalogReady, settled(feedRequest)]).then(([catalog, feed]) => {
      if (!stillHere()) return;
      if (!feed) {
        cacheInvalidate('siteHome');
        // One quiet automatic retry before leaving "Could not load" on screen: the
        // usual cause is a cold server that answers fine a moment later.
        if (!feedRetried) {
          feedRetried = true;
          window.setTimeout(() => { if (stillHere()) void loadHome(); }, 4000);
        }
      } else feedRetried = false;
      const selected = homepageSelections(catalog, feed, state.compatibilityFilter === "compatible"
        ? { edition: isEditionDesktopCompatible, mod: isModDesktopCompatible } : undefined);
      if (selected.released[0] !== initialSelection?.released[0]) paintFeature(selected.released[0]);
      document.querySelector('#home-popular-grid').previousElementSibling.querySelector('h2').textContent = 'Most Popular';
      const failed = !feed;
      paint('home-popular', feed ? (Array.isArray(feed.popularEditions)
        ? selected.popularEditions.map(homeEditionCard)
        : selected.popular.map(game => createGameCard(game))) : [], failed);
      paint('home-mods', selected.mods.map(mod => createModCard({
        ...mod,
        baseGameTitle: catalog.find(game => game.slug === mod.baseGameSlug)?.title || mod.baseGameTitle,
      })), failed);
      if (!initialSelection || selected.newest.length !== initialSelection.newest.length ||
          selected.newest.some((game, i) => game !== initialSelection.newest[i])) {
        paint('home-newest', selected.newest.map(game => createGameCard(game)), failed);
      }
      paint('home-editions', selected.editions.filter(({ edition }) => hasEditionDetail(edition)).map(homeEditionCard), failed);
      markViewReady(views.home);
    }),
  ];
  // Network panels settle independently. Boot, deep links and account refresh
  // can continue as soon as the local catalog is visible.
  void Promise.allSettled(sections).then(results => {
    for (const section of results) if (section.status === "rejected")
      console.warn("[home] Could not paint a section", section.reason?.message);
  });
  await catalogReady;
}
export function paintHomeGrids(catalog) { if (views.home?.querySelector('.site-home-layout')) void loadHome(catalog); }
export async function renderHomeView() {
  ensureHomeShell();
  await loadHome(state.catalogCache?.length ? state.catalogCache : undefined);
}
api.renderHomeView = renderHomeView;
api.paintHomeGrids = paintHomeGrids;

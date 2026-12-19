import { libraryShortcuts } from "./views/library.js";
import { mountPlayTogether } from "./playTogether.js";
import { createFreeOfferCard, createGameCard, createModCard } from './cards.js';
import { api, CACHE_TTL, cacheInvoke, cacheInvalidate, escapeHtml, resizedImageUrl, filterCatalogGames, markViewReady, state, views } from './shared.js';
import { diversifyOffers, homepageSelections } from './siteLayout.js';

const section = (id, title, view) => `<section><div class="section-header"><h2>${title}</h2><button class="site-text-link" data-home-view="${view}">See all →</button></div><div class="game-grid" id="${id}-grid"></div></section>`;
let socialSnapshot,playPanel,homeGames=[],homeInstalled=[];
async function paintTogether(){
  const host=document.getElementById("pb-for-you");
  if(!host)return;
  host.hidden=true;
  if(!homeGames.length||!socialSnapshot)return;
  const {partyPicks}=await import("./library-owned/picks.mjs").catch(()=>import("../../platform/public/library-owned/picks.mjs"));
  if(!socialSnapshot||!host.isConnected)return;
  const bySlug=new Map(homeGames.map(g=>[g.slug,g]));
  const choices=partyPicks(homeGames.map(g=>({...g,party:g.partyLaunchable??g.isMultiplayer??g.multiplayer})),socialSnapshot);
  host.hidden=!choices.length;
  const rail=host.querySelector(".pb-picks");
  rail.replaceChildren();
  for(const {slug,reason} of choices){
    const g=bySlug.get(slug),installed=homeInstalled.find(i=>i.slug===slug&&!i.pending);
    const card=document.createElement("button");card.className="pb-pick";card.type="button";
    const art=document.createElement("span");art.textContent=g.title[0];
    if(g.coverImage){
      const img=document.createElement("img");img.loading="lazy";img.alt="";img.src=resizedImageUrl(g.coverImage,256);
      img.onerror=()=>img.replaceWith(art);card.append(img);
    }else card.append(art);
    const name=document.createElement("strong");name.textContent=g.title;
    const label=document.createElement("small");label.textContent=reason;card.title=g.title+" · "+reason;
    card.append(name,label);
    card.onclick=()=>installed?api.navigateTo("library",{focusGame:slug}):api.openGameDetail(slug,"home");
    rail.append(card);
  }
}
let featuredLocal=false;
async function localHome(current){
  const installed=await cacheInvoke("installed",CACHE_TTL.installed,()=>window.playbound.getInstalled());
  if(current!==generation)return;
  homeInstalled=installed;
  const recent=installed.filter(g=>!g.pending&&Date.parse(g.lastPlayed)).sort((a,b)=>Date.parse(b.lastPlayed)-Date.parse(a.lastPlayed)).slice(0,9);
  const rail=document.getElementById("pb-recent");
  rail.replaceChildren();rail.hidden=!recent.length;
  if(!recent.length)return;
  featuredLocal=true;
  const catalog=new Map((Array.isArray(state.catalogCache)?state.catalogCache:[]).map(g=>[g.slug,g]));
  const feature=document.getElementById("home-feature");
  feature.setAttribute("aria-label","Jump back in");
  let selected,delay;
  function show(game,b){
    if(selected===b)return;
    selected?.setAttribute("aria-pressed","false");selected=b;b.setAttribute("aria-pressed","true");
    const entry=catalog.get(game.slug);
    const src=entry?.screenshots?.[0]||game.coverImage||entry?.coverImage;
    feature.replaceChildren();
    if(src){const img=document.createElement("img");img.src=src;img.alt="";img.className="site-feature-art";img.onerror=()=>img.remove();feature.append(img);}
    const copy=document.createElement("div");copy.className="site-feature-copy";
    copy.innerHTML='<p class="site-eyebrow">Jump back in</p><h2>'+escapeHtml(game.title||game.slug)+'</h2><p>Last played '+escapeHtml(new Date(game.lastPlayed).toLocaleDateString())+'</p>';
    copy.append(libraryShortcuts(game,entry));feature.append(copy);
  }
  for(const game of recent){
    const b=document.createElement("button");b.type="button";b.title=game.title;
    const src=game.coverImage||catalog.get(game.slug)?.coverImage;
    if(src){const img=document.createElement("img");img.src=resizedImageUrl(src,256);img.loading="lazy";img.alt="";img.onerror=()=>img.remove();b.append(img);}
    const name=document.createElement("span");name.textContent=game.title;b.append(name);
    b.onclick=()=>show(game,b);
    for(const e of ["focus","pointerenter"])b.addEventListener(e,()=>{clearTimeout(delay);delay=setTimeout(()=>{if(b.isConnected)show(game,b);},180);});
    b.onpointerleave=b.onblur=()=>clearTimeout(delay);
    rail.append(b);
    if(!selected)show(game,b);
  }
}
let generation = 0;
function ensureHomeShell() {
  if (views.home.querySelector('.site-home-layout')) return;
  views.home.innerHTML = `<div class="site-page-heading"><p class="site-eyebrow">Your Clubhouse</p><h1 class="view-title">Find your next game night.</h1><p class="view-sub">Great games, Good Company. One place to play.</p></div>
    <div class="site-home-layout"><div class="site-main-stack">
    <section id="home-feature" class="site-home-feature" aria-label="Latest released game">Loading your next game…</section>
    <div id="pb-recent" aria-label="Recently played" hidden></div>
    <section hidden id="pb-for-you"><div class="section-header"><h2>Play together tonight</h2><button class="site-text-link" data-home-view="multiplayer">Find players →</button></div><div class="pb-picks"></div></section>
    ${section('home-popular', 'Most Popular · Last 14 Days', 'games')}
    <section><div class="section-header"><h2>Next game night</h2><button class="site-text-link" data-home-view="events">Full schedule →</button></div><div id="home-next-night" class="site-panel site-pad"></div></section>
    ${section('home-free', 'Free games this week', 'deals')}
    ${section('home-newest', 'Newest Games', 'games')}
    ${section('home-editions', 'Newest Editions', 'games')}
    ${section('home-mods', 'Newest Mods', 'mods')}
    </div><aside class="site-home-rail">
    <div id="home-availability"></div>
    <section class="site-panel site-pad site-friend-view"><p class="site-eyebrow">Friend View</p><h2>Your friends, on top of any game</h2><img src="friend-view.png" alt="The Friend View window, showing friends online, the next friend free to play, and an Invite button" loading="lazy"><p>Shrink PlayBound to a small window that floats over whatever you're playing. See who's free and send an invite without alt-tabbing.</p><button type="button" class="btn-primary" id="home-friend-size">Try Friend View</button><p><kbd>Ctrl / ⌘ + P</kbd> opens it in game.</p><button class="btn-secondary" data-home-view="couch">Controller setup</button></section>
    <section class="site-panel site-pad"><h2>Discover more</h2><nav class="site-rail-links"><button data-home-web="/collections">Curated collections →</button><button data-home-view="deals">Free games & deals →</button><button data-home-web="/weekly">Weekly newsletter →</button><button data-home-view="multiplayer">Community servers →</button></nav></section>
    </aside></div>`;
  document.getElementById('home-friend-size').onclick = () => window.playbound.setFriendSize(true);
  views.home.querySelectorAll('[data-home-view]').forEach(button => button.addEventListener('click', () => api.navigateTo?.(button.dataset.homeView)));
  views.home.querySelectorAll('[data-home-web]').forEach(button => button.addEventListener('click', () => window.playbound.openExternal(`https://playbound.club${button.dataset.homeWeb}`)));
}
function paintFeature(game) {
  if(featuredLocal)return;
  const host = document.getElementById('home-feature'); host.replaceChildren();
  if (!game) { host.innerHTML = '<h2>Find your next game</h2><p>Explore the Games tab to discover something new.</p>'; return; }
  if (game.coverImage) { const image = document.createElement('img'); image.src = game.coverImage; image.alt = ''; image.className = 'site-feature-art'; host.append(image); }
  const copy = document.createElement('div'); copy.className = 'site-feature-copy';
  copy.innerHTML = `<p class="site-eyebrow">Latest release</p><h2>${escapeHtml(game.title)}</h2><p>${escapeHtml(game.tagline || game.blurb || game.description || '')}</p><button class="btn-primary">Explore game →</button>`;
  copy.querySelector('button').addEventListener('click', () => api.openGameDetail?.(game.slug, 'home')); host.append(copy);
}
const eventIcon = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const calendarIcon = eventIcon('<path d="M8 2v4m8-4v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/>');
const playersIcon = eventIcon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>');
const gamepadIcon = eventIcon('<path d="M6 12h4m-2-2v4m7-1h.01m2-2h.01M6 8h12a4 4 0 0 1 3.9 3.1l1.1 5.8a3 3 0 0 1-5 2.8l-2-1.7H8l-2 1.7a3 3 0 0 1-5-2.8l1.1-5.8A4 4 0 0 1 6 8Z"/>');
function paintNight(events, catalog) {
  const night = events.find(event => event.eventType === 'game_night' && !['cancelled', 'completed'].includes(event.status));
  const host = document.getElementById('home-next-night');
  host.className = night ? '' : 'site-panel site-pad';
  if (!night) {
    host.innerHTML = '<h3>Make the next game night happen</h3><p>Gather your friends around a game you love.</p><button class="btn-primary">Create event</button>';
    host.querySelector('button').addEventListener('click', () => window.playbound.openExternal('https://playbound.club/events/create')); return;
  }
  const start = new Date(night.startsAt);
  const end = night.endsAt ? new Date(night.endsAt) : null;
  const date = start.toLocaleDateString(undefined, {weekday:'long',month:'long',day:'numeric'});
  const timeOptions = {hour:'numeric',minute:'2-digit'};
  const when = end && !Number.isNaN(end.getTime())
    ? `${date} · ${start.toLocaleTimeString(undefined,timeOptions)} – ${end.toLocaleTimeString(undefined,{...timeOptions,timeZoneName:'short'})}`
    : `${date} · ${start.toLocaleTimeString(undefined,{...timeOptions,timeZoneName:'short'})}`;
  const gameTitle = catalog.find(game => game.slug === night.gameSlug)?.title || night.gameSlug;
  const badges = `${night.status === 'live' ? '<span class="site-night-live">● Live now</span>' : ''}<span class="site-night-type">${gamepadIcon} Game Night</span>${night.featured ? '<span class="site-night-featured">Featured</span>' : ''}`;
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
let feedRetried = false;
/**
 * The parts of home that depend on who is signed in. Home can paint before the
 * saved session resolves, and then is not repainted, so this also runs whenever
 * the account changes.
 */
function syncHomeAccount() {
  const connected = Boolean(state.accountState?.connected);
  const username = connected ? state.accountState.username : null;
  const availabilityHost = document.getElementById('home-availability');
  if (!availabilityHost) return;
  const owner = connected ? username || 'account' : '';
  if (availabilityHost.dataset.owner !== owner) {
    playPanel?.destroy?.();socialSnapshot=null;void paintTogether();
    availabilityHost.dataset.owner = owner;
    availabilityHost.replaceChildren();
    if (owner) {
      const panel = document.createElement('div');
      availabilityHost.appendChild(panel);
      playPanel=mountPlayTogether(panel,{onSnapshot:data=>{if(panel.isConnected){socialSnapshot=data;void paintTogether();}}});
    } else {
      availabilityHost.innerHTML = '<section class="site-panel site-pad"><h2>Play together</h2><p>Find friends who are free and invite them to play.</p><div class="site-rail-links"><button data-start-party>Start a Party →</button></div><button class="btn-primary" data-sign-in>Sign in to share availability</button></section>';
      availabilityHost.querySelector('[data-start-party]').addEventListener('click', () => api.navigateTo?.('multiplayer'));
      availabilityHost.querySelector('[data-sign-in]').addEventListener('click', () => window.playbound.signIn());
    }
  }
  const heading = views.home.querySelector('.site-page-heading h1');
  if (heading) heading.textContent = username ? `Good to see you, ${username}.` : 'Find your next game night.';
}
api.syncHomeAccount = syncHomeAccount;
async function loadHome(updatedCatalog) {
  const current = ++generation;
  featuredLocal=false;void localHome(current).catch(()=>{});
  let initialSelection;
  syncHomeAccount();
  // Catalog updates already contain the fresh list. Reading the renderer cache
  // here could repaint the bundled catalog over a successful background sync.
  const catalogRequest = Array.isArray(updatedCatalog)
    ? Promise.resolve(updatedCatalog)
    : window.playbound.getCatalog();
  // Paint native catalog immediately; slower editorial/network sections fill in later.
  void catalogRequest.then(raw => {
    if (current !== generation || !views.home.querySelector('.site-home-layout')) return;
    const catalog = filterCatalogGames(Array.isArray(raw) ? raw : raw?.games || []);
    const selected = homepageSelections(catalog, null);
    homeGames=catalog;void paintTogether();
    initialSelection = selected;
    paintFeature(selected.released[0]);
    paint('home-newest', selected.newest.map(game => createGameCard(game)));
    document.getElementById('home-popular-grid').innerHTML = '<p class="view-sub">Loading this week’s most popular games…</p>';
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
  const catalogReady = settled(catalogRequest).then(raw => filterCatalogGames(Array.isArray(raw) ? raw : raw?.games || []));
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
    Promise.all([catalogReady, settled(eventsRequest)]).then(([catalog, events]) => { if (stillHere()) paintNight(events?.events || [], catalog); }),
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
      const selected = homepageSelections(catalog, feed);
      if (selected.released[0] !== initialSelection?.released[0]) paintFeature(selected.released[0]);
      document.querySelector('#home-popular-grid').previousElementSibling.querySelector('h2').textContent = 'Most Popular · Last 14 Days';
      const failed = !feed;
      paint('home-popular', feed ? (Array.isArray(feed.popularEditions) ? selected.popularEditions.map(({game,edition}) => {
        if (!edition) return createGameCard(game);
        const card = createGameCard({...game,title:edition.slug === 'official' || /^official$/i.test(edition.name || '') ? game.title : edition.name,coverImage:edition.coverImage || game.coverImage,editions:[]});
        card.addEventListener('click', event => {event.stopImmediatePropagation(); api.openEditionDetail?.(game.slug,edition.slug);}, {capture:true});
        return card;
      }) : selected.popular.map(game => createGameCard(game))) : [], failed);
      paint('home-mods', selected.mods.map(mod => createModCard({
        ...mod,
        baseGameTitle: catalog.find(game => game.slug === mod.baseGameSlug)?.title || mod.baseGameTitle,
      })), failed);
      if (!initialSelection || selected.newest.length !== initialSelection.newest.length ||
          selected.newest.some((game, i) => game !== initialSelection.newest[i])) {
        paint('home-newest', selected.newest.map(game => createGameCard(game)), failed);
      }
      paint('home-editions', selected.editions.map(({game, edition}) => {
        const card = createGameCard({...game, title: edition.name || game.title, coverImage: edition.coverImage || game.coverImage, editions: []});
        card.addEventListener('click', event => { event.stopImmediatePropagation(); api.openEditionDetail?.(game.slug, edition.slug); }, { capture: true }); return card;
      }), failed);
      markViewReady(views.home);
    }),
  ];
  await Promise.all(sections);
}
export function paintHomeGrids(catalog) { if (views.home?.querySelector('.site-home-layout')) void loadHome(catalog); }
export async function renderHomeView() { ensureHomeShell(); await loadHome(); }
api.renderHomeView = renderHomeView;
api.paintHomeGrids = paintHomeGrids;

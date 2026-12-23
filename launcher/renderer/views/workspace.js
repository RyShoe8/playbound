import { uiIcon } from "../uiIcons.js";
import {machineGames as hostGames, catalogId} from "./hostGames.js";
import { mountMachines } from "./machinePanel.js";
import { mountHostingFlow } from "./hostingFlow.js";
import { mountPlanner, mountSoftwareBilling } from "./plannerView.js";
import { NAV_ICONS } from "../navIcons.js";
import {mountLocalMachine} from './localMachine.js';
import {createPanelDemo} from "./serverTools.js";
import {rentalCredential} from "./rentalCredential.js";
import {postTelemetry,api, escapeHtml, state, views, setStatus} from '../shared.js';
import {renderServerManager} from './serverManager.js';

const request = async (path, method = 'GET', body) => {
  const result = await window.playbound.workspaceRequest({path,method,body});
  if (result?.error) throw new Error(result.error);
  return result || {};
};
function heading(container, title, copy) {
  container.innerHTML = `<div class="site-page-heading"><h1 class="view-title">${title}</h1><p class="view-sub">${copy}</p></div><div class="workspace-body"><p role="status">Loading…</p></div>`;
  return container.querySelector('.workspace-body');
}
function failure(host, error, retry) {
  host.innerHTML = `<div class="site-panel site-pad"><p role="alert">${escapeHtml(error.message)}</p><button class="btn-secondary">Retry</button></div>`;
  host.querySelector('button').onclick = retry;
}
function signIn(host) {
  host.innerHTML = '<section class="site-panel site-pad"><h2>Bring your account with you</h2><p>Sign in to manage your servers and developer workspace inside PlayBound.</p><button class="btn-primary">Sign in</button></section>';
  host.querySelector('button').onclick = () => window.playbound.signIn();
}
async function action(button, run) {
  button.disabled = true;
  try { await run(); } catch(error) { setStatus(error.message, true); }
  finally { button.disabled = false; }
}
function input(label, name, value = '', type = 'text') {
  return `<label class="workspace-field">${escapeHtml(label)}<input class="input-text" name="${escapeHtml(name)}" type="${type}" value="${escapeHtml(String(value ?? ''))}"></label>`;
}

// Public plan and control panel data are shared with the web hosting page.
const promoMoney = (cents) => `$${((cents || 0) / 100).toFixed(2)}`;
const editionLabel = (slug) => String(slug).replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

/** The games on someone's current plan, or the party games. */
function promoCatalog(games, party) {
  const heading = party ? 'Party games' : 'Dedicated servers';
  const note = party ? 'Every party game is included. Pick a game to see how to play together. Game ownership and player limits still apply.' : 'Your current plan in this hosting region. Stop a server to reuse its slots.';
  const tiles = games.map(g => {
    const detail = party ? [g.origin === 'lan' ? 'Virtual LAN' : g.origin === 'couch' ? 'Remote couch co-op' : 'Party play', ...(g.editions || [])]
      : g.choices || (g.editions?.length ? g.editions.map(editionLabel) : ['Base game']);
    return `<button type="button" class="hosting-tile" data-game-slug="${escapeHtml(g.slug)}" data-match="${escapeHtml([g.slug, g.title].join(' ').toLowerCase())}">
      <span class="hosting-tile-art">${g.cover ? `<img src="${escapeHtml(g.cover)}" alt="" loading="lazy">` : ''}</span>
      <span class="hosting-tile-copy"><strong>${escapeHtml(g.title)}</strong>${(g.options?.length && !party ? g.options : detail.map(name=>({name}))).map(o=>`<small data-key="${escapeHtml([o.name,o.slug].join(" ").toLowerCase())}">${escapeHtml(o.name)}${o.max ? ' · '+(o.min===o.max?Number(o.max):Number(o.min)+'–'+Number(o.max))+' slots' : ''}</small>`).join("")}</span></button>`;
  }).join('');
  return `<section class="hosting-section hosting-card" data-catalog="${party?'party':'dedicated'}">
    <h2>${heading} · <span data-count>${games.length}</span></h2>
    <p class="view-sub">${note}</p>
    <input type="search" class="input-text" placeholder="Search ${heading.toLowerCase()} and editions" aria-label="Search ${heading.toLowerCase()}">
    <div class="hosting-games">${tiles}</div>
    <p role="status" hidden>No matches. Try another name.</p>
  </section>`;
}

function wirePromoCatalog(section) {
  const search=section.querySelector('input');
  search.oninput=()=>{
    const query=search.value.trim().toLowerCase();
    let count=0;
    for(const tile of section.querySelectorAll('[data-match]')){
      tile.hidden=!tile.dataset.match.includes(query)&&![...tile.querySelectorAll('small')].some(o=>o.dataset.key.includes(query));
      if(!tile.hidden) count++;
    }
    section.querySelector('[data-count]').textContent=count;
    section.querySelector('[role=status]').hidden=count!==0;
    section.querySelector('.hosting-games').scrollTop=0;
  };
}

function panelDemo() {
  return `<section class="hosting-card hosting-section hosting-demo"><div><p class="site-eyebrow">Practice server</p>
    <h2>Try the control panel first</h2><p class="view-sub">You get the same panel whichever way you host. Change maps, manage players and restore backups with sample data.</p></div>
    <div><button class="btn-primary" type="button" data-open-panel>Try the control panel</button></div></section>`;
}

/** Someone without a plan sees the same buying flow as the website. Setting up
 * your own machine or cloud account follows it while that tab is open. */
function hostingPromoHtml() {
  return `<div class="hosting-promo-page">
    <div data-hosting-flow></div>
    <div data-host-section="orbit" data-orbit-setup hidden></div>
    <div data-host-section="forge" data-forge-setup hidden></div>
    <div data-hosting-extra>${panelDemo()}</div>
  </div>`;
}

const plannerServices = () => ({
  icons: NAV_ICONS,
  hosts: () => request("/api/hosting/self-hosted","POST",{op:"list"}),
  track: postTelemetry,
  scan: () => window.playbound.getHardwareProfile(),
});
const mountLicense = (node, options) => mountSoftwareBilling(node, body=>request("/api/hosting/software","POST",body), url=>window.playbound.openExternal(url,{skipUtm:true}), options);

/** Swap the page for the real control panel on a practice server. */
async function openPanelDemo(page) {
  const demo = document.createElement('section');
  demo.className = "hosting-card hosting-section";
  demo.innerHTML = '<p class="site-eyebrow">Practice server · Simulated actions</p><div data-practice></div>';
  page.after(demo); page.hidden = true;
  const back = () => { demo.remove(); page.hidden = false; page.querySelector('[data-hosting-flow]').scrollIntoView({block:'start'}); };
  await renderServerManager(demo.querySelector('[data-practice]'),'demo-local',{request:createPanelDemo('demo-local'),escapeHtml,back});
  demo.scrollIntoView({block:'start'});
}

async function startCheckout({tier, region, slots, price}) {
  if (window.playbound.preview) throw new Error(`Preview only. ${slots} players at ${promoMoney(price)} per month. No order was placed.`);
  const key = `${tier}:${region}:${slots}:${price}`;
  const checkoutKey = (state.hostingCheckoutKeys ||= {})[key] ||= crypto.randomUUID().replaceAll('-', '');
  try {
    const data = await request('/api/hosting/checkout', 'POST', { tier, regionKey:region, slots, expectedPriceCents:price, checkoutKey });
    if (typeof data?.url !== 'string' || new URL(data.url).origin !== 'https://checkout.stripe.com') throw new Error('Checkout returned an invalid destination');
    window.playbound.openExternal(data.url);
    return 'Finish paying in your browser, then come back to My Servers.';
  } catch (error) {
    if (/hold has expired|session is no longer open|key already belongs/i.test(error.message)) delete state.hostingCheckoutKeys[key];
    throw error.message === 'SOLD_OUT' ? new Error('This size is full right now. Try another size, or check back soon.') : error;
  }
}

function wireHostingPromo(root, promo, account = {}) {
  const page = root.querySelector('.hosting-promo-page');
  const site = promo.partyImage || 'https://playbound.club';
  page.querySelector('[data-open-panel]').onclick = () => void openPanelDemo(page);
  return mountHostingFlow(page.querySelector('[data-hosting-flow]'), promo.planner || {games:[],plans:[],online:false}, {
    ...plannerServices(),
    popular: (promo.plans || [promo]).flatMap(p => (p.games || []).map(g => g.slug)),
    boost: promo.boost,
    partyGames: promo.partyGames,
    places: promo.places || promo.regions,
    statePaths: promo.statePaths,
    image: src => new URL(src, site).href,
    resume: true,
    locate: () => request('/api/geo/me'),
    stock: async (tier, region) => {
      const found = await request(`/api/hosting/availability?tier=${tier}&region=${encodeURIComponent(region)}`);
      return found.region === region ? found.slots : null;
    },
    checkout: startCheckout,
    tryPanel: () => void openPanelDemo(page),
    ...(account.softwareBilling || account.softwareSandbox ? {license: (node, choice) => mountLicense(node, {product:true, ...choice})} : {}),
    ...(state.accountState?.connected ? {} : {signIn: () => window.playbound.signIn()}),
    onChange: ({option}) => {
      for (const section of page.querySelectorAll('[data-host-section]')) section.hidden = section.dataset.hostSection !== option;
    },
  });
}

async function joinOrbitGame(slug,host,port){
  if(!Object.hasOwn(hostGames,slug)||!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)||!Number.isInteger(port))throw Error("Unknown server.");
  const profile=hostGames[slug];
  const [baseGame,editionSlug=null]=catalogId(slug).split(":");
  slug=baseGame;
  const installed=await window.playbound.getInstalled();
  const game=installed.find(g=>g.slug===slug);
  const editions=game?.installedEditions?.length ? game.installedEditions : game ? [game] : [];
  const target=editions.find(e=>!e.pending && (editionSlug ? e.editionSlug===editionSlug : !e.editionSlug || ["official","base"].includes(e.editionSlug)));
  if(!target){
    setStatus("Install the game before joining this server.");
    api.openGameDetail(slug,state.currentView);return;
  }
  const {maybeOfferPhoneControllerThenPlay}=await import("../phoneController.js");
  const {maybeShowLaunchGuidance}=await import("../guidanceModal.js");
  const {startGameSession}=await import("../shared.js");
  await maybeOfferPhoneControllerThenPlay({slug,gameSlug:slug},async opts=>{
    setStatus("Joining "+host+":"+port+"…");
    const result=await window.playbound.play(slug,{host,port},target.editionSlug||null,opts);
    startGameSession(slug,slug,result?.editionSlug||editionSlug);
    const address=(slug==="hurry-curry"?"ws://":"")+host+":"+port;
    if(profile.managed && result?.manualConnect){
      setStatus("Open multiplayer in " + profile.title + " and connect to " + address + ".");
    }
    if(slug==="factorio" || slug==="terraria"){
      const value=slug==="terraria"?host:address;
      const next=slug==="terraria"?"Choose Join via IP and enter port "+port:"Choose Multiplayer → Connect to address";
      try {
        await window.playbound.clipboardWrite(value);
        setStatus("Copied "+value+". "+next);
      } catch {
        setStatus(next+". Address: "+value);
      }
    }
    if(slug==="hurry-curry"){
      try {
        await window.playbound.clipboardWrite(address);
        setStatus("Address copied. In Hurry Curry, select Connect and paste "+address);
      } catch {
        setStatus("In Hurry Curry, select Connect and enter "+address);
      }
    }
    maybeShowLaunchGuidance(result,{title:slug,slug,address});
  },slug);
}
async function renderMyServersView() {
  const host = heading(views.myServers, 'My servers', 'Your saved worlds, players, maps, and server controls.');
  try {
    await fillMyServers(host);
  } finally {
    // Setting up this PC is the last step of the Forge tab. Without the sales
    // page it follows the servers.
    if (host.isConnected) void mountLocalMachine(host.querySelector('[data-forge-setup]')?.appendChild(document.createElement('div')) || host,{escapeHtml,back:renderMyServersView}).catch(error=>{
      if (host.isConnected) setStatus("Local hosting unavailable. " + error.message,true);
    });
  }
}
async function fillMyServers(host) {
  if (!state.accountState?.connected) {
    const promo = await window.playbound.getHostingPromo?.().catch(()=>null);
    if (!promo?.packages) return signIn(host);
    host.innerHTML = hostingPromoHtml();
    wireHostingPromo(host, promo);
    return;
  }
  try {
    const data = await request('/api/hosting/me');
    // Same rule as the website's My Servers page: only an active or past-due plan gets the dashboard.
    // A canceled, expired or missing plan gets the hosting promo, with any servers shared with you below it.
    const runnable = ['active', 'past_due'].includes(data.subscription?.status);
    let salesPlan;
    if (!runnable) {
      const promo = await window.playbound.getHostingPromo?.();
      if (promo && Array.isArray(promo.packages)) {
        host.innerHTML = `${hostingPromoHtml()}<div class="workspace-server-grid"></div>`;
        salesPlan = wireHostingPromo(host, promo, data);
      } else {
        host.innerHTML = `<section class="site-panel site-pad"><p class="site-eyebrow">PlayBound Dedicated</p><h2>Your games deserve a place to play.</h2><p>Host the games your people love. Give one game the whole room, or split your plan across several.</p><button class="btn-primary" id="hosting-fallback">Retry loading plans →</button></section><div class="workspace-server-grid"></div>`;
        host.querySelector('#hosting-fallback').onclick = renderMyServersView;
      }
    } else {
      host.innerHTML = `<section class="site-panel site-pad"><h2>${escapeHtml(data.subscription?.tierName || 'PlayBound Dedicated')}</h2><p>${`${data.subscription.slotCapacity} player slots · Up to ${Math.ceil(data.subscription.slotCapacity/8)} running servers · ${escapeHtml(data.subscription.regionLabel)}`}</p></section><div class="workspace-server-grid"></div>`;
    }
    if(data.machinePilot){
      if(window.playbound.hostingOrbit)void import("./lightsail.js").then(({mountOrbit})=>mountOrbit(host.querySelector('[data-orbit-setup]')||host,renderMyServersView,salesPlan?.cloudPlan)).catch(()=>{});
      const panel=document.createElement("div");
      panel.className="pb-planner pb-machines";
      host.prepend(panel);
      const machineRequest=body=>request("/api/hosting/self-hosted","POST",body);
      void machineRequest({op:"list"}).then(account=>mountMachines(panel,account,machineRequest,window.playbound.selectMachineOverlay,window.playbound.disconnectHostMachine,async(id,remove)=>{
        setStatus("Forge · Choose your Ubuntu server and review changes");
        try {
          const reply=await window.playbound.connectTrustedHost(id,remove);
          setStatus("Forge · "+(reply?.ok?(remove?"Service removed":id?"Service updated":"Machine connected"):reply?.cancelled?"Cancelled":reply?.error||"Refresh My Servers to check status."));
          return reply;
        } catch(error){setStatus("Forge · Check My Servers before retrying.");throw error}
      },joinOrbitGame,async body=>{
        const result=await window.playbound.createParty(body);
        if(!result?.party?.id)throw Error(result?.error||"Could not start the party.");
        await api.navigateTo("friends");
        await api.refreshFriendsData();
      })).catch(()=>panel.remove());
    }
    // The sales page shows the license as a step in its Forge and Orbit tabs.
    if((data.softwareBilling || data.softwareSandbox) && !host.querySelector('.hosting-promo-page')){
      const license=document.createElement("section");
      license.className="pb-planner pb-machines";
      host.prepend(license);
      mountLicense(license);
    }
    const grid = host.querySelector('.workspace-server-grid');
    for (const server of runnable ? [...(data.servers || []), ...(data.shared || [])] : (data.shared || [])) {
      const card = document.createElement('section'); card.className = 'site-panel site-pad';
      card.innerHTML = `<h2>${escapeHtml(server.name)}</h2><p>${escapeHtml(server.gameTitle)}${server.editionSlug ? ` · ${escapeHtml(server.editionSlug)}` : ''}</p><p>${escapeHtml(server.runtimeState)} · ${server.players ?? 'Unknown'} players / ${server.slots}</p><button class="btn-primary">Manage server</button>`;
      card.querySelector('button').onclick = () => renderServer(server.id); grid.append(card);
    }
    if (!grid.children.length && runnable) grid.innerHTML = '<p class="view-sub">No saved servers yet.</p>';
    if (runnable && data.games?.length) {
      const planning=document.createElement("details");
      planning.className="site-panel site-pad";
      planning.innerHTML='<summary>Plan another server</summary><div class="pb-planner"></div>';
      grid.before(planning);
      planning.ontoggle=async()=>{
        if(!planning.open || planning.dataset.loaded)return;
        const container=planning.querySelector(".pb-planner");
        container.textContent="Checking game options…";
        const promo=await window.playbound.getHostingPromo?.().catch(()=>null);
        if(!promo?.planner){container.textContent="Planner unavailable. Reopen to retry.";return}
        planning.dataset.loaded="1";
        mountPlanner(container,promo.planner,{...plannerServices(),popular:(promo.games||[]).map(g=>g.slug),account:data,
          create:(key,size)=>{
            form.elements.profileKey.value=key;
            form.elements.profileKey._syncCustomSelect?.();
            sync();
            form.elements.slots.value=String(size);
            form.elements.slots._syncCustomSelect?.();
            form.elements.name.focus();
          }});
      };
      const form = document.createElement('form'); form.className = 'site-panel site-pad workspace-form';
      const games = [...data.games].sort((a,b) => `${a.gameTitle} ${a.editionTitle || ''}`.localeCompare(`${b.gameTitle} ${b.editionTitle || ''}`));
      form.innerHTML = `<h2>Create a saved server</h2>${input('Server name','name')}<label class="workspace-field">Game & edition<select class="input-text" name="profileKey">${games.filter(game => !game.blocked && game.sizes?.length).map(game => `<option value="${escapeHtml(game.profileKey)}">${escapeHtml(game.gameTitle)}${game.editionTitle ? ` · ${escapeHtml(game.editionTitle)}` : ''}</option>`).join('')}</select></label><label class="workspace-field">Player count<select name="slots" class="input-text"></select></label><div data-credential></div><button type="submit" class="btn-primary">Save server</button>`;
      const sync = () => {
        const game = games.find(game => game.profileKey === form.elements.profileKey.value);
        form.elements.slots.innerHTML = (game?.sizes || []).filter(size => size >= 2).map(size => `<option>${size}</option>`).join('');
        form.elements.slots._syncCustomSelect?.();
        form.querySelector('[data-credential]').innerHTML = rentalCredential(game?.gameSlug);
        form.querySelector('button[type="submit"]').disabled = !form.elements.slots.value;
      };
      form.elements.profileKey.onchange = sync;
      sync();
      form.onsubmit = event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        if (submit.disabled) return;
        const {name,profileKey,slots,token} = form.elements;
        const body = {name:name.value,profileKey:profileKey.value,slots:Number(slots.value)};
        if (token) body.token = token.value;
        void action(submit, async () => {
          await request('/api/hosting/servers','POST',body);
          if (token) token.value = '';
          await renderMyServersView();
        });
      };
      host.append(form);
    }
    if (runnable) {
      const included = document.createElement('details');
      included.className = 'hosting-included';
      const boost = data.boost;
      included.innerHTML = '<summary>Games and editions on your plan' + (boost?.enabled ? ' with Party Boost' : '') + '</summary><div class="hosting-promo-page"></div>';
      const content = included.querySelector('.hosting-promo-page');
      const games = new Map();
      for (const g of data.games || []) {
        const item = games.get(g.gameSlug) || {slug:g.gameSlug,title:g.gameTitle,options:[]};
        item.options.push({name:g.editionTitle || g.editionSlug || 'Base game',min:g.sizes[0],max:g.sizes.at(-1)});
        games.set(g.gameSlug,item);
      }
      content.innerHTML = promoCatalog([...games.values()],false);
      wirePromoCatalog(content.querySelector('[data-catalog]'));
      content.querySelectorAll('[data-game-slug]').forEach(b=>b.onclick=()=>api.openGameDetail(b.dataset.gameSlug,'myServers'));
      if (boost?.enabled) {
        const label = document.createElement('p');
        label.textContent = boost.inUse ? 'Party Boost in use by '+boost.inUse.holderUsername : 'Add up to '+boost.seats+' extra slots to any party you join, even when all your server slots are in use. Game limits and capacity apply.';
        content.prepend(label);
      }
      included.ontoggle = async () => {
        if (!included.open || content.querySelector('[data-catalog="party"]')) return;
        const promo = await window.playbound.getHostingPromo?.().catch(()=>null);
        if (!promo?.partyGames || content.querySelector('[data-catalog="party"]')) return;
        content.insertAdjacentHTML('beforeend',promoCatalog(promo.partyGames,true));
        wirePromoCatalog(content.querySelector('[data-catalog="party"]'));
        content.querySelectorAll('[data-catalog="party"] [data-game-slug]').forEach(b=>b.onclick=()=>api.openGameDetail(b.dataset.gameSlug,'myServers'));
      };
      host.append(included);
    }
  } catch(error) { failure(host,error,renderMyServersView); }
}

async function renderServer(id) {
  const host = heading(views.myServers, 'Server management', 'Your server, players, maps, and saved worlds in one place.');
  try {
    await renderServerManager(host, id, {request, escapeHtml, back: renderMyServersView});
  } catch(error) { failure(host,error,() => renderServer(id)); }
}

const DEV_ICONS = {
  shield: uiIcon("shieldCheck", "", 18),
  games: uiIcon("games", "", 18),
  studio: uiIcon("building", "", 18),
  spark: uiIcon("sparkles", "", 18),
  edit: uiIcon("pencil", "", 18),
  link: uiIcon("externalLink", "", 18),
};

/*
 * Same layout as the website's Developer Dashboard: the editorial-standard
 * notice, the claim and submit actions, three stat tiles, a grid of game cards
 * with cover art and status, and the studio profile list. Editing still happens
 * here in the launcher, inline under the card you pick.
 */
async function renderDeveloperView() {
  const host = heading(views.developer, 'Developer Dashboard', 'Manage your games and studio identity on PlayBound.');
  if (!state.accountState?.connected) return signIn(host);
  try {
    const [games, profiles] = await Promise.all([request('/api/developer/games'), request('/api/developer/profile')]);
    const gameList = games.games || [];
    const studios = profiles.developers || [];
    const role = String(state.accountState?.role || 'user');
    host.innerHTML = `<div class="dev-dashboard">
      <div class="dev-notice">${DEV_ICONS.shield}<div><h2>PlayBound Editorial Standard &amp; Developer Ownership</h2><p>You own your game’s presentation — descriptions, trailers, screenshots, system requirements, and installation links. PlayBound’s Quality Bar assessments, editorial reviews, and staff highlights are independently authored and maintained by our editorial staff to preserve reader trust and neutrality.</p></div></div>
      <div class="dev-stats">
        <div class="dev-stat"><span class="dev-stat-label">${DEV_ICONS.games}Games Managed</span><strong>${gameList.length}</strong></div>
        <div class="dev-stat"><span class="dev-stat-label">${DEV_ICONS.studio}Studios Linked</span><strong>${studios.length}</strong></div>
        <div class="dev-stat"><span class="dev-stat-label">${DEV_ICONS.spark}Account Role</span><strong style="font-size:16px;text-transform:capitalize">${escapeHtml(role)}</strong></div>
      </div>
      <section class="dev-section"><h2>Your Games</h2><div id="dev-games"></div></section>
      <section class="dev-section"><h2>Your Studio Profiles</h2><div id="dev-studios"></div></section>
    </div>`;

    const gamesHost = host.querySelector('#dev-games');
    if (!gameList.length) {
      gamesHost.innerHTML = `<div class="dev-empty">${DEV_ICONS.games}<h3>No games linked yet</h3></div>`;
    } else {
      const grid = document.createElement('div'); grid.className = 'dev-game-grid'; gamesHost.append(grid);
      for (const game of gameList) {
        const card = document.createElement('div'); card.className = 'dev-game-card';
        card.innerHTML = `<div class="dev-game-art">${game.coverImage ? `<img src="${escapeHtml(game.coverImage)}" alt="" loading="lazy">` : '<span>No cover image</span>'}<span class="dev-status">${escapeHtml(String(game.status || 'published'))}</span></div>
          <div class="dev-game-body"><h3>${escapeHtml(game.title)}</h3><p>${escapeHtml(game.tagline || 'No tagline set')}</p>
          <div class="dev-game-actions"><button class="btn-primary btn-sm dev-edit">${DEV_ICONS.edit}Edit Page</button><button class="btn-secondary btn-sm dev-view" title="View game" aria-label="View game">${DEV_ICONS.link}</button></div></div>`;
        card.querySelector('.dev-view').onclick = () => api.openGameDetail(game.slug, 'developer');
        const editButton = card.querySelector('.dev-edit');
        editButton.onclick = () => action(editButton, async () => {
          if (card.querySelector('form')) { card.querySelector('form').remove(); return; }
          const {game: full} = await request(`/api/developer/games/${game.slug}`);
          const form = document.createElement('form'); form.className = 'workspace-form dev-inline-form';
          form.innerHTML = `${input('Tagline','tagline',full.tagline)}<label class="workspace-field">Description<textarea name="description" class="input-text"></textarea></label>${input('Website','website',full.website,'url')}<button class="btn-primary">Save game</button>`;
          form.elements.description.value = full.description || '';
          form.onsubmit = (event) => { event.preventDefault(); void action(form.querySelector('button'), async () => { await request(`/api/developer/games/${game.slug}`,'PATCH',{...full,tagline:form.elements.tagline.value,description:form.elements.description.value,website:form.elements.website.value}); setStatus('Game saved.'); await renderDeveloperView(); }); };
          card.append(form);
        });
        grid.append(card);
      }
    }

    const studiosHost = host.querySelector('#dev-studios');
    if (!studios.length) {
      studiosHost.innerHTML = `<div class="dev-empty dev-empty-small">${DEV_ICONS.studio}<p>No developer studio profile is linked to your account yet.</p></div>`;
    } else {
      const list = document.createElement('div'); list.className = 'dev-studio-list'; studiosHost.append(list);
      for (const profile of studios) {
        const row = document.createElement('div'); row.className = 'dev-studio';
        row.innerHTML = `<div class="dev-studio-head"><div><h3>${escapeHtml(profile.name)}</h3><p>${escapeHtml(profile.tagline || profile.location || 'Studio profile')}</p></div><div class="dev-game-actions"><button class="btn-secondary btn-sm dev-edit">${DEV_ICONS.edit}Edit Studio</button></div></div>`;
        row.querySelector('.dev-edit').onclick = () => {
          const open = row.querySelector('form'); if (open) { open.remove(); return; }
          const form = document.createElement('form'); form.className = 'workspace-form dev-inline-form';
          form.innerHTML = `${input('Studio name','name',profile.name)}${input('Tagline','tagline',profile.tagline)}${input('Website','website',profile.website,'url')}<label class="workspace-field">About<textarea name="about" class="input-text"></textarea></label><button class="btn-primary">Save studio</button>`;
          form.elements.about.value = profile.about || '';
          form.onsubmit = (event) => { event.preventDefault(); void action(form.querySelector('button'), async () => { await request('/api/developer/profile','PATCH',{...profile,name:form.elements.name.value,tagline:form.elements.tagline.value,website:form.elements.website.value,about:form.elements.about.value}); setStatus('Studio saved.'); await renderDeveloperView(); }); };
          row.append(form);
        };
        list.append(row);
      }
    }
  } catch(error) { failure(host,error,renderDeveloperView); }
}
api.renderMyServersView = renderMyServersView;
api.renderDeveloperView = renderDeveloperView;

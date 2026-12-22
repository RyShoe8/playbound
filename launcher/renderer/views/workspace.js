import {machineGames as hostGames} from "./hostGames.js";
import { mountMachines } from "./machinePanel.js";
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
const CHECK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
const SERVER_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/></svg>';

function hostingMapSvg(promo) {
  const active = promo.regions || [];
  const label = active.length ? `US hosting regions: ${active.map((r) => r.label).join(', ')}` : 'Map of the contiguous United States';
  const paths = (promo.statePaths || []).map((d) => `<path d="${escapeHtml(d)}" class="hosting-map-state"/>`).join('');
  const pins = active.filter((r) => r.point).map((r) => `<g><circle cx="${r.point.x}" cy="${r.point.y}" r="35" class="hosting-map-glow"/><circle cx="${r.point.x}" cy="${r.point.y}" r="11" class="hosting-map-ring"/><circle cx="${r.point.x}" cy="${r.point.y}" r="5" class="hosting-map-dot"/><text x="${r.point.x + 14}" y="${r.point.y + 4}" class="hosting-map-label">${escapeHtml(r.label)}</text></g>`).join('');
  return `<svg viewBox="0 0 800 430" role="img" aria-label="${escapeHtml(label)}" class="hosting-map">${paths}${pins}</svg><div class="hosting-map-pills">${active.map((r) => `<span>${escapeHtml(r.label)}</span>`).join('')}</div>`;
}

function promoCatalog(games, party, packages = [], current = false) {
  const heading = party ? 'Party games' : 'Dedicated servers';
  const note = party ? 'Every party game is included. Pick a game to see how to play together. Game ownership and player limits still apply.' : current ? 'Your current plan in this hosting region. Stop a server to reuse its slots.' : 'Filter by package to see every game and edition it can run. Stopped servers free their slots.';
  const tiles = games.map(g => {
    const detail = party ? [g.origin === 'lan' ? 'Virtual LAN' : g.origin === 'couch' ? 'Remote couch co-op' : 'Party play', ...(g.editions || [])]
      : g.choices || (g.editions?.length ? g.editions.map(editionLabel) : ['Base game']);
    return `<button type="button" class="hosting-tile" data-game-slug="${escapeHtml(g.slug)}" data-match="${escapeHtml([g.slug, g.title].join(' ').toLowerCase())}">
      <span class="hosting-tile-art">${g.cover ? `<img src="${escapeHtml(g.cover)}" alt="" loading="lazy">` : ''}</span>
      <span class="hosting-tile-copy"><strong>${escapeHtml(g.title)}</strong>${(g.options?.length && !party ? g.options : detail.map(name=>({name}))).map(o=>`<small data-min="${Number(o.min||0)}" data-max="${Number(o.max||0)}" data-key="${escapeHtml([o.name,o.slug].join(" ").toLowerCase())}">${escapeHtml(o.name)}<span></span></small>`).join("")}</span></button>`;
  }).join('');
  return `<section class="hosting-section hosting-card" data-catalog="${party?'party':'dedicated'}">
    <h2>${heading} · <span data-count>${games.length}</span></h2>
    ${party || current ? '' : `<div class="hosting-hero-actions" role="group" aria-label="Filter dedicated games by package">${[{slots:0},...packages].map(pkg=>`<button type="button" class="btn-secondary" data-size="${Number(pkg.slots)}">${pkg.slots ? pkg.slots+' slots · '+promoMoney(pkg.priceCents)+'/mo' : 'All packages'}</button>`).join('')}</div>`}
    <p class="view-sub">${note}</p>
    <input type="search" class="input-text" placeholder="Search ${heading.toLowerCase()} and editions" aria-label="Search ${heading.toLowerCase()}">
    <div class="hosting-games">${tiles}</div>
    <p role="status" hidden>No matches. Try another name.</p>

  </section>`;
}

function wirePromoCatalog(section,picker) {
  const search=section.querySelector('input');
  const tiles=section.querySelectorAll('[data-match]');
  const buttons=section.querySelectorAll('[data-size]');
  let slots=0;
  function refresh(){
    const query=search.value.trim().toLowerCase();
    let count=0;
    for(const tile of tiles){
      let available=false, match=tile.dataset.match.includes(query);
      for(const label of tile.querySelectorAll('small')){
        const min=Number(label.dataset.min),max=Math.min(Number(label.dataset.max),slots||Infinity);
        label.hidden=!!slots && min>slots;
        if(label.hidden)continue;
        available=true;
        match ||= label.dataset.key.includes(query);
        if(max)label.querySelector('span').textContent=' · '+(min===max?max:min+'–'+max)+' slots';
      }
      tile.hidden=!available||!match;
      if(!tile.hidden) count++;
    }
    section.querySelector('[data-count]').textContent=count;
    section.querySelector('[role=status]').hidden=count!==0;
    section.querySelector('.hosting-games').scrollTop=0;
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.size)===slots)));
  }
  search.oninput=refresh;
  // Keep the search query while comparing packages.
  for(const b of buttons)b.onclick=()=>{
    slots=Number(b.dataset.size);
    if(slots && picker){
      picker.value=String(slots);
      picker.dispatchEvent(new Event('change',{bubbles:true}));
    }else refresh();
  };
  if(buttons.length&&picker)picker.addEventListener('change',()=>{slots=Number(picker.value);refresh()});
  refresh();
}

function panelDemo() {
  return `<section class="hosting-card hosting-section hosting-demo"><div><p class="site-eyebrow">Server control panel</p>
    <h2>Run game night from the same place you play.</h2><p class="view-sub">Change maps, manage players or restore your settings in a practice server. Sample data resets when you leave.</p></div>
    <div><button class="btn-primary" type="button" data-open-panel>Try the control panel</button></div></section>`;
}

import { mountPlanner,mountSoftwareBilling } from "./plannerView.js";
function wirePreview(root,promo){
  const picker=root.querySelector('#hosting-slots');
  root.querySelectorAll('[data-catalog]').forEach(section=>wirePromoCatalog(section,picker));
  const page=root.querySelector('.hosting-promo-page');
  page.querySelector('[data-open-panel]').onclick=async()=>{
    const demo=document.createElement('section');
    demo.className="hosting-card hosting-section";
    demo.innerHTML='<p class="site-eyebrow">Practice server · Simulated actions</p><div data-practice></div>';
    page.after(demo);page.hidden=true;
    const back=()=>{demo.remove();page.hidden=false;page.querySelector('[data-open-panel]').focus();};
    await renderServerManager(demo.querySelector('[data-practice]'),'demo-local',{request:createPanelDemo('demo-local'),escapeHtml,back});
    demo.scrollIntoView({block:'start'});
  };
  for(const tab of page.querySelectorAll('[data-plan]')) tab.onclick=()=>{
    const plan=promo.plans.find(item=>item.key===tab.dataset.plan);
    if(!plan)return;
    const next={...promo,...plan,available:plan.available&&!!state.accountState?.connected};
    page.outerHTML=hostingPromoHtml(next);
    wireHostingPromo(root,next);
    root.querySelector('[data-plan][aria-pressed=true]')?.focus();
  };
  for(const link of root.querySelectorAll('[data-browse]'))link.onclick=()=>{
    if(link.dataset.browse==='package')picker?.dispatchEvent(new Event('change',{bubbles:true}));
    const target=link.dataset.browse==='panel'?'.hosting-demo':link.dataset.browse==='party'?'[data-catalog="party"]':'[data-catalog="dedicated"]';
    root.querySelector(target)?.scrollIntoView({block:'start'});
  };
}

function hostingPromoHtml(promo) {
  const heroCovers = (promo.hero || []).map((g) => `<div><img src="${escapeHtml(g.cover)}" alt="${escapeHtml(g.name)} cover art" loading="lazy"></div>`).join('');
  const packages = promo.packages || [];
  const picker = `<div class="hosting-picker">
      <label for="hosting-slots">Slots and monthly price</label>
      <p>One pool for every game you host. No setup fee.</p>
      ${promo.regions?.length>1?`<label for="hosting-region">Server location</label><select id="hosting-region" class="input-text">${promo.regions.map(r=>`<option value="${escapeHtml(r.key)}">${escapeHtml(r.label)}</option>`).join('')}</select>`:escapeHtml(promo.region)}
      ${packages.length ? `<select id="hosting-slots" class="input-text">${packages.map((p) => `<option value="${p.slots}">${p.slots} slots · ${Math.ceil(p.slots/8)} ${p.slots<=8?"server":"servers"} — ${promoMoney(p.priceCents)}/month</option>`).join('')}</select><p id="hosting-slots-note">${packages[0].slots} slots · ${Math.ceil(packages[0].slots/8)} running server(s) at a time. Stopped servers free their slots.</p>` : '<p>Packages will be announced soon.</p>'}
      ${promo.available && packages.length ? `<button type="button" class="btn-primary" id="hosting-checkout">Choose ${packages[0].slots} slots</button>` : '<p class="hosting-soon">Early access — coming soon</p>'}
      <button type="button" class="btn-secondary" data-browse="package">See games and editions for this package ↓</button>
      <p id="hosting-error" role="alert" class="hosting-error" hidden></p>
    </div>`;
  return `<div class="hosting-promo-page">
    <section class="hosting-hero"><div class="hosting-hero-art" aria-hidden="true">${heroCovers}<div class="hosting-hero-fade"></div></div>
      <div class="hosting-hero-copy"><p class="site-eyebrow">PlayBound Hosting</p><h2>What do you want to play?</h2><p>Pick your games and tell us how many friends are joining. Compare PlayBound hosting with running a server on your own hardware or cloud account.</p>
      <div class="hosting-hero-actions"><button type="button" class="btn-primary" id="hosting-explore">Explore plans</button><button class="btn-secondary" data-browse="dedicated">${promo.gameCount} dedicated games</button>${promo.partyGames ? `<button class="btn-secondary" data-browse="party">${promo.partyGames.length} party games</button>` : ""}${promo.games ? '<button class="btn-secondary" data-browse="panel">Try the panel</button>' : ""}</div></div></section>
    <div class="pb-planner"></div><section id="hosting-plans" class="hosting-section"><div><h2>PlayBound Arena</h2>
      <div class="hosting-hero-actions" role="group" aria-label="Hosting plans">${(promo.plans||[]).map(p=>`<button type="button" data-plan="${escapeHtml(p.key)}" aria-pressed="${promo.key===p.key}" class="${promo.key===p.key?'btn-primary':'btn-secondary'}">${escapeHtml(p.name)} · ${p.gameCount} games${p.available?'':' (preview)'}</button>`).join('')}</div><p class="view-sub">Save 10 servers. Run one per eight slots, rounded up.</p></div>
      <article class="hosting-plan"><div class="hosting-plan-head"><span class="hosting-plan-icon">${SERVER_ICON}</span><h3>${escapeHtml(promo.name||"Basic")}</h3><p>Flexible game hosting for your group or community.</p><p class="hosting-plan-count">${promo.gameCount} dedicated games · ${promo.serverChoiceCount ?? promo.gameCount + promo.editionCount} server options</p>${promo.partyGames ? `<p class="hosting-plan-count">${promo.partyGames.length} party games${promo.boost?.enabled ? ` with Party Boost` : ""}</p>` : ""}</div>
        <ul class="hosting-features">${(promo.features || []).map((f) => `<li>${CHECK_ICON}${escapeHtml(f)}</li>`).join('')}</ul>
        ${picker}
      </article></section>
    ${promo.boost?.enabled ? `<section class="hosting-card hosting-section hosting-demo"><div><h2>Party Boost</h2><p>Get up to ${promo.boost.seats} extra slots for any party you join, even when all your server slots are in use. One party at a time. Game limits and capacity apply.</p></div>${promo.partyImage?`<img style="max-width:100%;border-radius:12px" alt="PlayBound party lobby showing three friends getting ready" loading="lazy" src="${escapeHtml(promo.partyImage)}">`:""}</section>` : ''}
    ${panelDemo()}
    ${promoCatalog(promo.games || [], false, packages)}
    ${promo.partyGames ? promoCatalog(promo.partyGames, true) : ''}
    <section class="hosting-section hosting-card"><h2>Where we host</h2><p class="view-sub">Choose the region closest to your players when you subscribe.</p>${hostingMapSvg(promo)}</section>
  </div>`;
}

const savedHostingPlan = body => request("/api/hosting/plan",body?"POST":"GET",body);
// Keep the mounted planner and filters alive when switching sections. These
// tabs apply only to the sales page, never the subscriber's management panel.
function organizeHosting(root,promo) {
  const page=root.querySelector('.hosting-promo-page');
  if(!page)return;
  const planner=page.querySelector('.pb-planner');
  const demo=page.querySelector('[data-open-panel]').closest('section');
  const location=page.lastElementChild;
  const boost=page.querySelector('.hosting-demo:not(:has([data-open-panel]))');
  const chooser=page.querySelector('#hosting-plans');
  const cards=planner.querySelector('.pbp-cards');
  const links=document.createElement('div');
  links.className='pb-host-actions';
  const overview=document.createElement("section");
  overview.className="hosting-card site-pad";
  overview.innerHTML='<p class="site-eyebrow">Server planner</p><h2>How much do I need?</h2><p>Pick your games and group size. Compare a hosted plan with your own PC or cloud server.</p><button class="btn-primary" type="button">Plan a setup</button>';
  demo.querySelector("h2").textContent="See the controls";
  demo.querySelector(".site-eyebrow").textContent="Practice server";
  demo.querySelector("p:not(.site-eyebrow)").textContent="Try changing maps, managing players and restoring backups with sample data.";
  if(cards)links.append(overview);
  links.append(demo);
  const bar=document.createElement("nav");
  bar.className="pb-tablist pb-host-tabs";bar.setAttribute("aria-label","Compare hosting");
  if(cards)cards.after(links,bar);else page.querySelector(".hosting-hero").after(links,bar);
  const panes = new Map();
  function panel(key,label,children){
    const nodes=children.filter(Boolean);
    if(!nodes.length)return;
    const button=document.createElement("button");
    button.type="button";button.textContent=label;button.dataset.hostTab=key;
    bar.append(button);panes.set(key,{button,nodes});
    button.onclick=()=>show(key);
  }
  function show(key,scroll=true){
    if(!panes.has(key))key=panes.keys().next().value;
    for(const [name,{button,nodes}] of panes){
      button.setAttribute("aria-pressed",String(name===key));
      for(const item of nodes){item.classList.toggle("pb-host-inactive",name!==key);}
    }
    if(scroll)bar.scrollIntoView({block:"start"});
  }
  panel("planner","Plan a setup",[...planner.children].filter(el=>el.matches('.pbp-intro,.pbp-body,.pbp-license')));
  panel("packages","Arena packages",[chooser]);
  panel("dedicated","Dedicated games · "+promo.gameCount,[page.querySelector('[data-catalog="dedicated"]')]);
  panel("party","Party games · "+(promo.partyGames?.length||0),[boost,page.querySelector('[data-catalog="party"]')]);
  panel("region","Locations",[location]);
  overview.querySelector("button").onclick=()=>show("planner");
  page.querySelector("#hosting-explore").onclick=()=>show("packages");
  for (const link of page.querySelectorAll("[data-browse]")){
    if(link.dataset.browse==="panel")link.onclick=()=>page.querySelector('[data-open-panel]').click();
    else link.onclick=()=>{
      if(link.dataset.browse==="package")page.querySelector('#hosting-slots')?.dispatchEvent(new Event("change",{bubbles:true}));
      show(link.dataset.browse==="party"?"party":"dedicated");
    };
  }
  page.querySelector('[data-open-panel]').closest("section").classList.add("pb-sandbox");
  show("packages",false);
}

function wireHostingPromo(root, promo) {
  wirePreview(root, promo);
  const planner=root.querySelector('.pb-planner');
  if(planner && promo.planner) mountPlanner(planner,promo.planner,{
    showPlanner:()=>root.querySelector('[data-host-tab="planner"]')?.click(),
    hosts:()=>request("/api/hosting/self-hosted","POST",{op:"list"}),track:postTelemetry,plan:savedHostingPlan,
    scan:()=>window.playbound.getHardwareProfile(),
    choose:({tier,slots,region})=>{
      if(tier!==promo.key)root.querySelector('[data-plan="'+tier+'"]')?.click();
      root.querySelector('[data-host-tab="packages"]')?.click();
      const location=root.querySelector('#hosting-region');
      if(location){location.value=region;location.dispatchEvent(new Event('change',{bubbles:true}));}
      const picker=root.querySelector('#hosting-slots');
      if(!picker)return;
      picker.value=String(slots);
      picker.dispatchEvent(new Event('change',{bubbles:true}));
      picker.scrollIntoView({block:'center'});
      picker.focus({preventScroll:true});
    }
  });
  root.querySelectorAll('[data-game-slug]').forEach(button => button.addEventListener('click', () => api.openGameDetail(button.dataset.gameSlug, 'myServers')));
  if(document.documentElement.matches('[data-pb~="hosting"]'))organizeHosting(root,promo);
  else root.querySelector('#hosting-explore')?.addEventListener('click', () => root.querySelector(promo.planner?'.pb-planner':'#hosting-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const select = root.querySelector('#hosting-slots');
  const checkout = root.querySelector('#hosting-checkout');
  const error = root.querySelector('#hosting-error');
  let stock=null;
  const region=root.querySelector('#hosting-region');
  let regionKey=promo.regionKey;
  function refreshStock(){
    stock=null;
    if(region)regionKey=region.value;
    select?.onchange?.();
    if(checkout&&select&&promo.key)void request("/api/hosting/availability?tier="+promo.key+(region?"&region="+encodeURIComponent(regionKey):"")).then(result=>{
    if(checkout.isConnected&&result?.region===regionKey&&Array.isArray(result.slots)){
      stock=result.slots;
      select.onchange?.();
    }
  }).catch(()=>{});
  }
  if(region)region.onchange=refreshStock;
  refreshStock();
  if (select) select.onchange = () => {
    const slots = Number(select.value);
    root.querySelector('#hosting-slots-note').textContent = `${slots} slots · ${Math.ceil(slots/8)} running server(s) at a time. Stopped servers free their slots.`;
    if (checkout) { checkout.disabled=!!stock&&!stock.includes(slots); checkout.textContent = checkout.disabled?"Currently full in this region":`Choose ${slots} slots`; }
    error.hidden = true;
  };
  if (checkout && window.playbound.preview) {
    checkout.onclick = () => {
      const slots=Number(select.value);
      const item=promo.packages.find(p=>p.slots===slots);
      if(!item)return;
      error.textContent="Preview only. "+slots+" slots at "+(item.priceCents/100).toLocaleString("en-US",{style:"currency",currency:"USD"})+" per month. No order was placed.";
      error.hidden=false;
    };
  } else if (checkout) checkout.onclick = () => action(checkout, async () => {
    error.hidden = true;
    try {
      const slots = Number(select.value);
      const expectedPriceCents=promo.packages.find(p=>p.slots===slots)?.priceCents;
      const key = `${promo.key||"basic"}:${regionKey}:${slots}:${expectedPriceCents}`;
      let checkoutKey = state.hostingCheckoutKeys?.[key];
      if (!checkoutKey) { checkoutKey = (crypto.randomUUID?.() || String(Date.now())).replaceAll('-', ''); (state.hostingCheckoutKeys ||= {})[key] = checkoutKey; }
      const data = await request('/api/hosting/checkout', 'POST', { tier:promo.key||"basic", regionKey, slots, expectedPriceCents, checkoutKey });
      if (typeof data?.url !== 'string' || new URL(data.url).origin !== 'https://checkout.stripe.com') throw new Error('Checkout returned an invalid destination');
      window.playbound.openExternal(data.url);
    } catch (err) {
      const message = err.message === 'SOLD_OUT' ? 'No hosting capacity is available in this region right now. Please try again later.' : err.message;
      error.textContent = message; error.hidden = false;
    }
  });
}

async function joinOrbitGame(slug,host,port){
  if(!Object.hasOwn(hostGames,slug)||!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)||!Number.isInteger(port))throw Error("Unknown server.");
  const profile=hostGames[slug];
  const [baseGame,editionSlug=null]=slug.split(":");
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
  void mountLocalMachine(host,{escapeHtml,back:renderMyServersView}).catch(error=>{
    if (host.isConnected) setStatus("Local hosting unavailable. " + error.message,true);
  });
  if (!state.accountState?.connected) {
    const promo = await window.playbound.getHostingPromo?.().catch(()=>null);
    if (!promo?.packages) return signIn(host);
    host.innerHTML = hostingPromoHtml({...promo, available:false});
    wireHostingPromo(host, promo);
    if (promo.available) {
      const slot = host.querySelector('.hosting-soon');
      if (slot) signIn(slot);
    }
    return;
  }
  try {
    const data = await request('/api/hosting/me');
    // Same rule as the website's My Servers page: only an active or past-due plan gets the dashboard.
    // A canceled, expired or missing plan gets the hosting promo, with any servers shared with you below it.
    const runnable = ['active', 'past_due'].includes(data.subscription?.status);
    if (!runnable) {
      const promo = await window.playbound.getHostingPromo?.();
      if (promo && Array.isArray(promo.packages)) {
        host.innerHTML = `${hostingPromoHtml(promo)}<div class="workspace-server-grid"></div>`;
        wireHostingPromo(host, promo);
      } else {
        host.innerHTML = `<section class="site-panel site-pad"><p class="site-eyebrow">PlayBound Dedicated</p><h2>Your games deserve a place to play.</h2><p>Host the games your people love. Give one game the whole room, or split your plan across several.</p><button class="btn-primary" id="hosting-fallback">Retry loading plans →</button></section><div class="workspace-server-grid"></div>`;
        host.querySelector('#hosting-fallback').onclick = renderMyServersView;
      }
    } else {
      host.innerHTML = `<section class="site-panel site-pad"><h2>${escapeHtml(data.subscription?.tierName || 'PlayBound Dedicated')}</h2><p>${`${data.subscription.slotCapacity} player slots · Up to ${Math.ceil(data.subscription.slotCapacity/8)} running servers · ${escapeHtml(data.subscription.regionLabel)}`}</p></section><div class="workspace-server-grid"></div>`;
    }
    if(data.machinePilot){
      if(window.playbound.hostingOrbit)void import("./lightsail.js").then(({mountOrbit})=>mountOrbit(host,renderMyServersView)).catch(()=>{});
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
    if(data.softwareBilling || data.softwareSandbox){
      const license=document.createElement("section");
      license.className="pb-planner pb-machines";
      host.prepend(license);
      mountSoftwareBilling(license,body=>request("/api/hosting/software","POST",body),url=>window.playbound.openExternal(url,{skipUtm:true}));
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
        mountPlanner(container,promo.planner,{hosts:()=>request("/api/hosting/self-hosted","POST",{op:"list"}),track:postTelemetry,plan:savedHostingPlan,account:data,scan:()=>window.playbound.getHardwareProfile(),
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
      content.innerHTML = promoCatalog([...games.values()],false,[],true);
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

const devIcon = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const DEV_ICONS = {
  shield: devIcon('<path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3z"/><path d="m9 12 2 2 4-4"/>'),
  games: devIcon('<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>'),
  studio: devIcon('<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>'),
  spark: devIcon('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>'),
  edit: devIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  link: devIcon('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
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

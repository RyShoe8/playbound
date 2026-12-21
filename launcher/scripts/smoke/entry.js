// Test-only entry: the real bootstrap, main process and preload run unchanged.
// This directory is excluded from packaged applications.
const { app, dialog, ipcMain, session, shell, globalShortcut } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.PLAYBOUND_SMOKE_ROOT;
if (!root || !path.isAbsolute(root) || app.isPackaged) throw new Error('Isolated smoke profile required');
app.setPath('userData', root);
app.setPath('sessionData', path.join(root, 'session'));
app.setAppPath(path.join(__dirname, '../..'));
app.setAsDefaultProtocolClient = () => false;
app.setLoginItemSettings = () => {};
globalShortcut.register = () => false;
const recordError = error => fs.appendFileSync(path.join(root, 'runtime-errors.log'), String(error?.stack || error) + '\n');
process.on('uncaughtExceptionMonitor', recordError);
process.on('unhandledRejection', recordError);
app.on('web-contents-created', (_event, contents) => {
  contents.on('preload-error', (_event, _preload, error) => recordError(error));
  contents.on('render-process-gone', (_event, details) => recordError(JSON.stringify(details)));
});
shell.openExternal = async () => { throw new Error('External navigation disabled in smoke test'); };
fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ gamesDir: path.join(root, 'games'), apiBase: 'http://localhost:1' }));
// No credentials or live API requests: background refreshes receive empty data.
global.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, done) => done({ cancel: true }));
});
const fixture = {
  slug: 'smoke-fixture', title: 'Smoke Fixture Game', summary: 'Offline launcher smoke fixture',
  description: 'Offline launcher smoke fixture', genres: ['Action'], platforms: ['windows', 'linux', 'macos'],
  art: ['#123456', '#654321'], standalone: true, multiplayer: true, features: ['Controller Support'],
  installType: 'zip', downloadUrl: 'http://localhost:1/fixture.zip',
};
if(process.env.PLAYBOUND_SMOKE_DISC){
  fixture.slug=process.env.PLAYBOUND_SMOKE_DISC;
  fixture.accessTier="VALUE";
  fixture.commerce={requiresPurchase:true,physicalCopies:[{title:"PC CD-ROM",priceCents:1495,url:"https://www.ebay.com/itm/123456789012"}]};
}
const account = process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' ? {connected:false} : { connected: true, userId: 'smoke-user', username: 'Smoke User' };
// Install is simulated (no download), but it leaves a real game on disk and a
// real record in installed.json, so Uninstall runs the launcher's own removal
// code against it.
const stateFile = path.join(root, 'installed.json');
const gameDir = path.join(root, 'games', fixture.slug);
const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
const installed = () => Boolean(readState()[fixture.slug]);
const detail = () => ({ ...fixture, installed: installed(), installedPath: installed() ? gameDir : null });
// The real uninstall asks for confirmation; answer "Uninstall" for that dialog only.
dialog.showMessageBox = async (...args) => {
  const opts = args.find(a => a && typeof a === 'object' && 'buttons' in a) || {};
  return { response: opts.title === 'Uninstall game' ? 0 : (opts.cancelId ?? 1) };
};
let dealsRequests = 0;

const handlers = {
  // Ordinary smoke profiles have finished onboarding. The setup-specific
  // tests below override this; never probe or install real host drivers.
  'get-first-run-setup': () => ({ show: false }),
  'complete-first-run-setup': () => true,
  'install-vigem': () => { throw new Error('Driver installation disabled in smoke tests'); },
  'install-netbird': () => { throw new Error('Network installation disabled in smoke tests'); },
  'workspace-request': (_event,input) => input.path === '/api/hosting/me' ? {subscription:{status:'active',tierName:'PlayBound Dedicated',slotCapacity:8,regionLabel:'US Central'},servers:[],shared:[]} : input.path === '/api/developer/games' ? {games:[]} : {developers:[]},
  'get-deals': () => process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' && dealsRequests++ === 0 ? {ok:false,freeOffers:[],discounted:[]} : ({ok:true,freeOffers:[],discounted:[{title:'Fixture Deal',genres:['Strategy'],storeKey:'steam',storeName:'Steam',currentPriceCents:100,regularPriceCents:1000,discountPercent:90}]}),
  'get-server-index': () => ({ games: [{...fixture,supported:true}] }),
  'get-community-servers': () => ({servers:[{name:'A community server with a deliberately long name for compact windows',gameSlug:fixture.slug,gameTitle:fixture.title,host:'2001:db8:1234:5678:abcd:1234:5678:abcd',port:1234,players:8,maxPlayers:16,bots:4,map:'A_very_long_map_name_that_must_stay_inside_the_server_browser',location:'United States'}]}),
  'get-servers': () => ({supported:true,servers:[{name:'Fixture Server',gameSlug:fixture.slug,host:'127.0.0.1',port:1234,players:2,maxPlayers:16,map:'Fixture Map',location:'United States'}]}),
  'ping-hosts': () => ({}),
  'get-lfg': () => ({ users: [] }),
  'get-live-stats': () => ({ ok: false }),
  'get-free-offers': () => ({ offers: [] }),
  'get-events': () => ({events:[{id:'smoke-event',title:'Fixture Game Night',gameSlug:'smoke-fixture',eventType:'game_night',status:'scheduled',startsAt:'2030-01-01T20:00:00Z',endsAt:'2030-01-01T22:00:00Z',description:'Bring your friends for a relaxed evening of multiplayer.',maxParticipants:8,counts:{going:2},coverImage:process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' ? null : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="300"%3E%3Crect width="400" height="300" fill="%23123456"/%3E%3C/svg%3E'}]}),
  'get-mods-catalog': () => ({mods:[]}),
  'get-hosting-promo': () => null,
  'get-multiplayer-activity': () => ({summary:{totalServerPlayers:0,totalOpenParties:0,totalUsersLooking:0,totalServersOnline:0},games:[]}),
  'get-controller-support': () => ({ supported: false }),
  'get-recently-played': () => [],
  'get-catalog': () => [process.env.PLAYBOUND_SMOKE_EDITIONS ? {...detail(),accessTier:'VALUE',fromPriceCents:499,saleListPriceCents:999,salePercentOff:50} : detail()],
  'get-home-feed': async () => {
    if (process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' && !fs.existsSync(path.join(root, 'home-feed-ready'))) {
      if (!fs.existsSync(path.join(root, 'hold-home-feed'))) return null;
      const deadline = Date.now() + 30000;
      while (!fs.existsSync(path.join(root, 'home-feed-ready'))) {
        if (Date.now() >= deadline) return null;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }
    return {released:['smoke-fixture'],popular:['smoke-fixture'],editions:[{gameSlug:'smoke-fixture',edition:{slug:'fixture-edition',name:'Fixture Edition'}}],mods:[{slug:'fixture-mod',title:'Fixture Mod',baseGameSlug:'smoke-fixture'}]};
  },
  'get-game-detail': () => detail(),
  'get-game-guides': () => ({ guides: [{title:'Guide fixture', excerpt:'Excerpt', body:'Full guide <text>'}] }),
  'get-game-discussions': () => ({ topics: [{title:'Discussion fixture', body:'Full topic text'}] }),
  'get-editions': () => ({ editions: process.env.PLAYBOUND_SMOKE_EDITIONS ? [
    {gameSlug:fixture.slug,editionSlug:'community',editionName:'Community Fixture',requiresBaseGame:true,baseInstalled:installed(),editionId:'fixture-edition',platforms:['Windows','macOS','Linux'],genres:['Action'],features:[],tags:[],installMethod:'official_download'},
    {gameSlug:fixture.slug,editionSlug:'official',editionName:'Virtual Official',virtual:true,editionId:'virtual:fixture'}
  ] : [] }),
  'get-account': () => account,
  'get-friends': () => ({ friends: [] }),
  'get-friend-requests': () => ({ incoming: [], outgoing: [] }),
  'get-parties': () => ({ myParties: [], discoverable: [] }),
  'get-play-availability': () => ({
    availability: { timezone: 'UTC', window: null, weekly: [] }, recentGames: [],
    friends: [{ id: 'friend-1', username: 'Smoke Friend', online: true, recentGames: [], sharedGames: [{ slug: fixture.slug }],
      availability: { timezone: 'UTC', weekly: [], window: { startsAt: new Date(Date.now() - 60000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString() } } }],
    matchCandidates: [{ id: 'public-1', username: 'Public Player', online: true, recentGames: [], sharedGames: [{ slug: fixture.slug }],
      availability: { timezone: 'UTC', weekly: [], window: { startsAt: new Date(Date.now() - 60000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString() } } }],
  }),
  'patch-play-availability': (_event, patch) => patch.window !== undefined ? { window: patch.window } : { preferences: patch },
  'send-friend-message': () => ({ ok: true }),
  'create-party': () => ({ party: { id: 'smoke-party' } }),
  'invite-to-party': () => ({ results: [{ status: 201 }] }),
  'get-party-sync': () => ({ friends: [], incoming: [], outgoing: [], myParties: [], discoverable: [] }),
  'get-installed': () => installed() ? [detail()] : [],
  'install': (_event, slug) => {
    if (slug !== fixture.slug) throw new Error('Only fixture installation is allowed');
    const exe = path.join(gameDir, 'SmokeFixture.exe');
    fs.mkdirSync(path.join(gameDir, 'data'), { recursive: true });
    fs.writeFileSync(exe, 'smoke-fixture');
    fs.writeFileSync(path.join(gameDir, 'data', 'level.dat'), 'level');
    fs.writeFileSync(stateFile, JSON.stringify({
      [slug]: { editions: { official: { version: '1.0', exe, dir: gameDir, editionSlug: 'official', installedAt: new Date().toISOString() } } },
    }));
    return { status: 'installed', exe, dir: gameDir };
  },
  // No 'uninstall' entry: the real handler in main.js runs.
};
// First-run setup as Windows or macOS would show it (Linux has nothing to offer).
if (process.env.PLAYBOUND_SMOKE_SETUP_OS) {
  const { firstRunComponents } = require('../../services/setupComponents');
  const os = process.env.PLAYBOUND_SMOKE_SETUP_OS;
  handlers['get-first-run-setup'] = () => ({ show: true, os, components: firstRunComponents(os).map(c => ({ ...c, installed: false })) });
  handlers['complete-first-run-setup'] = () => true;
  const slowOk = () => new Promise(resolve => setTimeout(() => resolve({ ok: true }), 900));
  handlers['install-vigem'] = slowOk;
  handlers['install-netbird'] = slowOk;
}
if (process.env.PLAYBOUND_HOSTING_PROMO) {
  let savedPlan;
  handlers['workspace-request'] = (_event,input) => {
    if(input.path==='/api/hosting/plan'){
      if(input.method==='POST')savedPlan=input.body;
      return {choice:savedPlan};
    }
    return {subscription:null, shared:[]};
  };
  handlers['get-hosting-promo'] = () => ({
    planner:{online:true,games:[{key:'a:base',title:'OpenArena',name:'Base game',slug:'openarena',edition:'',sample:{cores:1,ram:2,players:8,count:12,date:'2026-12-01'}}],plans:[{tier:'basic',region:'us-central',label:'Dallas',packages:[{slots:4,price:800},{slots:12,price:2100}],sizes:{'a:base':[2,3,4,5,6,7,8]}}]},
    gameCount:15, editionCount:1, available:true, region:'US Central', regionKey:'us-central',
    boost:{enabled:true,seats:4}, packages:[{slots:4,priceCents:800},{slots:12,priceCents:2100}],
    games:Array.from({length:15},(_,i)=>({slug:'game-'+i,title:'Game '+i,options:[{name:i===14?'Original':'Base game',min:i===14?10:2,max:10}]})),
    partyGames:Array.from({length:16},(_,i)=>({slug:'party-'+i,title:'Party '+i})),
    panelTour:[{name:'Players',headline:'See who’s connected',detail:'Check the roster before restarting a busy room.',rows:[['Gizmo','24 ms']]},{name:'Maps',headline:'Plan the next round',detail:'Set the rotation before everyone votes for the same map again.',rows:[['Thunderstruck','Live'],['Blood Run','Next'],['Fuse','In rotation']]},{name:'Backups'},{name:'Console'}],
  });
}
if (process.env.PLAYBOUND_SMOKE_HOSTING) handlers['workspace-request'] = require('./hosting-fixture').createHostingFixture(root);
if (process.env.PLAYBOUND_SMOKE_PARTY_VERSIONS) {
  Object.assign(handlers, require('./party-versions-fixture')(root, process.env.PLAYBOUND_SMOKE_PARTY_VERSIONS));
}
if (process.env.PLAYBOUND_SMOKE_RECOVERY) require('./recovery-fixture')(root);
if (process.env.PLAYBOUND_SMOKE_INPUT) {
  handlers['get-game-detail'] = () => ({ ...detail(), features: [], status: process.env.PLAYBOUND_SMOKE_INPUT,
    controls: { schemes: [{ scheme: 'controller', supported: true, bindings: [] }] } });
  handlers['get-controller-support'] = () => ({ kind: 'unknown' });
  handlers['get-playbound-controls-availability'] = () => ({ available: false });
  handlers.play = (_event, _slug, _join, _edition, opts) => {
    fs.writeFileSync(path.join(root, 'input-choice.json'), JSON.stringify(opts));
    return { status: 'launched' };
  };
}
if (process.env.PLAYBOUND_SMOKE_ARMA) {
  const arma = require('./arma-fixture');
  Object.assign(handlers, arma(root));
  app.whenReady().then(() => arma.verifyInstallPaths(root));
}
if (process.env.PLAYBOUND_SMOKE_IMPORT) {
  delete handlers['get-installed'];
  require('../../catalog');
  require.cache[require.resolve('../../catalog')].exports = [];
  const steam = require('../../services/discoverSteamGames');
  const discover = steam.discoverSteamGames;
  steam.discoverSteamGames = () => discover([root]);
  const inventory = require('../../services/storeInventory');
  const readInventory = inventory.readStoreInventory;
  inventory.readStoreInventory = options => readInventory({
    ...options, steamRoots: [root], epicManifestRoots: [], gameRoots: [], uninstallRows: [],
  });
  const stores = require('../../services/discoverStoreGames');
  for (const name of Object.keys(stores)) stores[name] = async () => [];
  const native = require('../../services/discoverNativeGames');
  for (const name of Object.keys(native)) native[name] = async () => [];
  require('../../services/main/gameFixes').listUninstallRegistryDump = async () => [];
}
if(process.env.PLAYBOUND_SMOKE_SHELF==="1"){
 const games=["xonotic","supertux","warzone-2100","endless-sky","naev","shattered-pixel-dungeon","battle-for-wesnoth","supertuxkart","zero-k","openttd","mindustry","0ad"].map((slug,i)=>({
   ...fixture,slug,title:slug.split("-").map(p=>p[0].toUpperCase()+p.slice(1)).join(" "),installed:true,exe:"fixture.exe",dir:root,
   features:["Online Multiplayer"],hasServerBrowser:true,lastPlayed:new Date(Date.now()-86400000*i).toISOString(),
   coverImage:require("node:url").pathToFileURL(path.resolve(__dirname,"../../../platform/public/games",slug,"cover.webp")).href
 }));
 handlers["scan-library-candidates"]=()=>new Promise(resolve=>setTimeout(()=>resolve([]),500));
 handlers["owned-store-library"]=()=>({games:[]});
 handlers["local-store-libraries"]=()=>[];
 const rct=games.find(g=>g.slug==="supertux");
 Object.assign(rct,{slug:"rollercoaster-tycoon",title:"RollerCoaster Tycoon",editionSlug:"openrct2",
   editions:[{slug:"openrct2",name:"OpenRCT2",isDefault:true,type:"enhanced"}],
   installedEditions:[{editionSlug:"openrct2",editionName:"OpenRCT2",exe:"fixture.exe",dir:root}]});
 const multi=games.find(g=>g.slug==="naev");
 Object.assign(multi,{slug:"openra",title:"OpenRA",editionSlug:"combined-arms",
   editions:[{slug:"combined-arms",name:"Combined Arms"}],
   installedEditions:[{editionSlug:"combined-arms",editionName:"Combined Arms",exe:"mod.exe",dir:root},
     {editionSlug:"official",editionName:"OpenRA (Official)",exe:"RedAlert.exe",dir:root}]});
 handlers["get-installed"]=handlers["get-catalog"]=()=>games;
 const availability=handlers["get-play-availability"];
 handlers["get-play-availability"]=()=>{
   const data=availability();
   data.friends[0].playing={slug:"xonotic",title:"Xonotic"};
   data.friends[0].sharedGames=[{slug:"openttd"}];
   data.recentGames=["Mindustry"];
   return data;
 };
 if(process.env.PLAYBOUND_SMOKE_LIBRARY_PARTY==="1"){
   const fixtureParty=require("./party-versions-fixture")(root,"servers")["get-party-sync"]().myParties[0];
   handlers["create-party"]=(_event,body)=>({party:{...fixtureParty,gameSlug:body.gameSlug,capacity:{cap:4,poolAvailable:0}}});
   // The first poll can lag behind creation.
   handlers["get-party-sync"]=()=>({friends:[],incoming:[],outgoing:[],myParties:[],discoverable:[]});
 }
 const marks=new Map([["xonotic",{slug:"xonotic",folder:"Co-op"}]]);
 handlers["library-shelf"]=(_event,body)=>{
   if(!body)return {owner:account.userId,items:[...marks.values()]};
   if(body.owner!==account.userId)throw Error("Unexpected account");
   for(const item of body.changes)marks.set(item.slug,{...marks.get(item.slug),...item});
   return {owner:account.userId,saved:true};
 };
}
if(process.env.PLAYBOUND_SMOKE_MACHINES==="1"){
 let signedIn=false;
 handlers['hosting-orbit']=(_event,input)=>{
  if(input.op==='inventory')return {available:true,entries:[]};
  if(input.op==='select')return {ok:true};
  if(input.op==='cloudLogin'){signedIn=true;return {account:"123456789012"}}
  if(input.op==='cloudInfo')return {guided:true,regions:['us-east-1'],account:signedIn?'123456789012':undefined};
  if(input.op==='cloudDiscover')return {account:"123456789012",hosts:[]};
  return {error:"Unexpected simulated action"};
 };
}
const handle = ipcMain.handle.bind(ipcMain);
if (process.env.PLAYBOUND_SMOKE_GRAPHICS) {
  handlers['get-hardware-defaults'] = () => ({ profiles: ['Balanced'] });
  let enabled = false;
  handlers['get-graphics-enhancement'] = () => ({ recipe: { wrapper: 'dgvoodoo', api: 'd3d9', arch: 'x86' }, enabled });
  handlers['set-graphics-enhancement'] = (_event, _slug, _edition, value) => ({ enabled: (enabled = value) });
}
ipcMain.handle = (name, listener) => handle(name, name === 'get-bootstrap-state'
  ? async (...args) => ({ ...await listener(...args), ...(process.env.PLAYBOUND_PREVIEW_HOME==="1"?{localMachinePilot:true}:{}), catalog: process.env.PLAYBOUND_SMOKE_SHELF==="1"?handlers["get-catalog"]():[detail()], account, recent: [] })
  : handlers[name] || listener);
require('../../bootstrap');

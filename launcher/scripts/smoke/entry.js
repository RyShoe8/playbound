// Test-only entry: the real bootstrap, main process and preload run unchanged.
// This directory is excluded from packaged applications.
const { app, dialog, ipcMain, session, shell, globalShortcut } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.PLAYBOUND_SMOKE_ROOT;
if (!root || !path.isAbsolute(root) || app.isPackaged) throw new Error('Isolated smoke profile required');
app.setPath('userData', root);
app.setPath('sessionData', path.join(root, 'session'));
const releaseArchive = process.env.PLAYBOUND_TEST_ARCHIVE === "1";
// A directory-only QA build can live outside dist, leaving existing release artifacts intact.
const packageDir = process.env.PLAYBOUND_TEST_ARCHIVE_DIR || path.resolve(__dirname, '../../dist/win-unpacked');
const appPath = releaseArchive ? path.resolve(packageDir, 'resources/app.asar') : path.resolve(__dirname, '../..');
if (releaseArchive && !fs.existsSync(path.join(appPath, 'bootstrap.js'))) throw Error("Missing packaged launcher archive");
app.setAppPath(appPath);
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
const libraryRestart = process.env.PLAYBOUND_SMOKE_LIBRARY_RESTART === "1";
if (!libraryRestart || !fs.existsSync(path.join(root, "settings.json"))) {
  fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ gamesDir: path.join(root, 'games'), apiBase: process.env.PLAYBOUND_SMOKE_SITE || 'http://localhost:1',
    ...(libraryRestart ? { formerGamesDirs: [path.join(root, "previous")] } : {}),
    ...(process.env.PLAYBOUND_SMOKE_SITE ? { launcherToken: 'smoke-token' } : {}) }));
}
// An opt-in local test may use only a temporary preview identity and three
// exact loopback routes. The party snapshot below also stays on loopback. All normal smoke requests stay offline.
const localTransfer = process.env.PB_LOCAL_TRANSFER_TEST === "1" && process.env.PLAYBOUND_PREVIEW === "1";
const loopbackFetch = global.fetch;
if(localTransfer) {
  fs.writeFileSync(path.join(root, "settings.json"),JSON.stringify({ gamesDir:path.join(root,"games"),
    apiBase:"http://localhost:1", launcherToken:"offline-test", remoteDeviceName:process.env.PB_TRANSFER_NAME || "Studio PC" }));
}
if (process.env.PLAYBOUND_SMOKE_SIGN_IN === "1") global.createStoreSignIn = require("../../services/storeSignIn").createStoreSignIn;
global.fetch = async (raw,init) => {
  // The sign-in test hands its code to its own loopback site.
  if (process.env.PLAYBOUND_SMOKE_SIGN_IN === "1" && /^http:\/\/localhost:\d+\/api\/library\/token(?:\/exchange)?$/.test(String(raw))
    && String(raw).startsWith(process.env.PLAYBOUND_SMOKE_SITE + "/")) return loopbackFetch(raw, init);
  if(localTransfer && init?.method==="POST"){
    const route=new URL(String(raw)).pathname;
    if(["/api/presence/start","/api/presence/heartbeat","/api/launcher/transfer"].includes(route)){
      const temp=JSON.parse(fs.readFileSync(path.join(__dirname,"../../dist/preview-checks/local-accounts.json"),"utf8"));
      if(!temp.email[0].endsWith("@example.invalid")||!/^[a-f0-9]{64}$/.test(temp.deviceToken))throw Error("No preview receiver");
      const result=await loopbackFetch("http://127.0.0.1:3216"+route,{...init,redirect:"error",
        headers:{...init.headers,authorization:"Bearer "+temp.deviceToken}});
      fs.appendFileSync(path.join(root,"receiver.log"),route+" "+result.status+"\n");
      return result;
    }
  }
  return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
};
app.whenReady().then(() => {
  if (process.env.PLAYBOUND_SMOKE_WEB_GAME === "1") {
    const partition = require("../../services/browserGames").partitionFor("poolsim", {});
    session.fromPartition(partition).protocol.handle("https", request =>
      request.url === "https://poolsim.com/login-test" ? Response.redirect("https://accounts.google.com/o/oauth2/auth?state=private-test") :
      request.url === "https://poolsim.com/" ? new Response("<title>Offline pool table</title>", {
        headers: {"content-type":"text/html"},
      }) : new Response(null, {status:404}));
  }
  // Player pictures come from the checked-out site instead of the network.
  if (process.env.PLAYBOUND_SMOKE_PICTURES === "1") {
    require("electron").protocol.handle("https", request => {
      const name = /^https:\/\/playbound\.test\/avatars\/([a-z0-9]+\.svg)$/.exec(request.url)?.[1];
      return name ? new Response(fs.readFileSync(path.join(__dirname, "../../../platform/public/avatars", name)),
        {headers:{"content-type":"image/svg+xml"}}) : new Response(null, {status:404});
    });
  }
  // Normal runs stay offline. The opt-in loopback integration checks only
  // its public OpenRA screenshot. No account, API or launcher requests.
  const asset = process.env.PB_TEST_LOCAL_CAMPAIGN === "1" && process.env.PLAYBOUND_SMOKE_CAMPAIGN === "1"
    ? process.env.PB_TEST_CAMPAIGN_ART : "";
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (request, done) => {
    const approved = asset && request.resourceType === "image" && request.method === "GET" &&
      request.url === asset && /^https:\/\/mt8u2b96lweefbpb\.public\.blob\.vercel-storage\.com\/games\/openra\/shot-[a-z0-9-]+\.webp$/.test(asset);
    done({cancel:!approved && !(process.env.PLAYBOUND_SMOKE_PICTURES === "1" && request.url.startsWith("https://playbound.test/avatars/"))});
  });
});
const fixture = {
  slug: 'smoke-fixture', title: 'Smoke Fixture Game', summary: 'Offline launcher smoke fixture',
  description: 'Offline launcher smoke fixture', genres: ['Action'], platforms: ['windows', 'linux', 'macos'],
  art: ['#123456', '#654321'], standalone: true, multiplayer: true, features: ['Controller Support'],
  installType: 'zip', downloadUrl: 'http://localhost:1/fixture.zip',
};
if(localTransfer) {fixture.slug = "openra"; fixture.title = "OpenRA";}
if(process.env.PLAYBOUND_SMOKE_DISC){
  fixture.slug=process.env.PLAYBOUND_SMOKE_DISC;
  fixture.accessTier="VALUE";
  fixture.commerce={requiresPurchase:true,physicalCopies:[{title:"PC CD-ROM",priceCents:1495,url:"https://www.ebay.com/itm/123456789012"}]};
}
const account = process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' ? {connected:false} : { connected: true, userId: 'smoke-user', username: 'Smoke User',
  ...(process.env.PLAYBOUND_SMOKE_SITE ? {apiBase:process.env.PLAYBOUND_SMOKE_SITE} : {}),
  ...(process.env.PLAYBOUND_SMOKE_PICTURES === "1" ? {apiBase:"https://playbound.test"} : {}) };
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
  'get-events': () => ({events:[{id:'smoke-event',title:'Fixture Cup',gameSlug:'smoke-fixture',eventType:'tournament',status:'scheduled',startsAt:'2030-01-01T20:00:00Z',endsAt:'2030-01-01T22:00:00Z',description:'Bring your friends for a relaxed evening of multiplayer.',maxParticipants:8,counts:{going:2},coverImage:process.env.PLAYBOUND_SMOKE_SIGNED_OUT === '1' ? null : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="300"%3E%3Crect width="400" height="300" fill="%23123456"/%3E%3C/svg%3E'},{id:'smoke-planned',title:'Saturday Party',gameSlug:'smoke-fixture',eventType:'party',status:'scheduled',startsAt:'2030-01-02T20:00:00Z',endsAt:'2030-01-02T22:00:00Z',maxParticipants:8,counts:{going:2}}]}),
  'get-mods-catalog': () => ({mods: process.env.PLAYBOUND_SMOKE_CATALOG ? Array.from({length:85}, (_, i) => ({
    slug: "mod-" + i, title: "Mod " + i, baseGameSlug: i === 0 ? "xonotic" : "catalog-15",
    baseGameTitle: i === 0 ? "Xonotic" : "Catalog game 15", tags: [i % 2 ? "Maps" : "Textures"],
    platforms: ["Windows", "macOS", "Linux"], downloadKind: "direct-zip",
  })) : []}),
  'get-hosting-promo': () => null,
  'get-multiplayer-activity': () => ({
    summary: {totalServerPlayers:0,totalOpenParties:0,totalUsersLooking:0,totalServersOnline:0},
    games: [{gameSlug:"fixture-one",gameTitle:"Fixture One"}, {gameSlug:"fixture-two",gameTitle:"Fixture Two"}],
  }),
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
  'get-hardware-compatibility': (_event, slug, opts) => opts?.modSlugs?.[0] === "fixture-mod" && slug === "smoke-fixture" && opts.editionSlug === "community"
    ? {hasProfile:true,result:{display:{label:"Meets minimum",device:["Mod fixture graphics"],notes:[],bars:[]}}}
    : opts?.editionSlug
    ? { hasProfile:false }
    : { hasProfile:true, result:{display:{
        label:"Some checks incomplete", device:["Fixture graphics"],
        notes:["DirectX 9 support hasn’t been verified on this PC."],
        bars:[{key:"ramMB", label:"Memory (RAM)", state:"enough", status:"Meets minimum", have:"16 GB", min:"4 GB", percent:100, mark:25}],
      }}},
  'get-game-detail': () => process.env.PLAYBOUND_SMOKE_EDITIONS
    ? { ...detail(), releaseYear: 2002, publishedAt: "2026-12-25T00:00:00Z", bestFor:['Playing with friends'], whyWePickedIt:'Old reason',
        soundtrack:{composers:['Fixture composer'], includedWithGame:true, links:[]}, systemRequirements:{min:'Windows, 4 GB RAM, 250 MB storage'},
        longDescription:'First paragraph.\n\nSecond paragraph.\n\n## Teams\n- Allies — Decoys\n- GDI — Walkers <sample>',
        completionTimes: { rows: [{label:'Main story', duration:'23 h', reports:333}] } }
    : detail(),
  'get-game-activity': () => ({personal:[["Sessions","4"],["Last played","Dec 25, 2026"]],total:"6h",community:[],badges:[],earned:0}),
  'get-game-guides': () => ({ guides: [{title:'Guide fixture', excerpt:'Excerpt', body:'Full **guide** <text>'}] }),
  'get-game-discussions': () => ({ topics: [{title:'Discussion fixture', body:'Full topic text'}] }),
  'get-editions': () => ({ editions: process.env.PLAYBOUND_SMOKE_EDITIONS ? [
    {gameSlug:fixture.slug,editionSlug:'community',editionName:'Community Fixture',shortLabel:'Co-op campaign',requiresBaseGame:true,baseInstalled:installed(),editionId:'fixture-edition',platforms:['Windows','macOS','Linux'],genres:['Action'],features:[],tags:[],installMethod:'official_download',
      requirements:{min:'Windows, 8 GB RAM, 512 MB storage'},longDescription:'An alternative campaign.',
      completionTimes:{rows:[{label:'Main story',duration:'45 min',reports:2,sample:'2 reports'}]}},
    {gameSlug:fixture.slug,editionSlug:'official',editionName:'Virtual Official',virtual:true,editionId:'virtual:fixture'}
  ] : [] }),
  'get-account': () => account,
  'get-multi-pass': () => ({multiPassPublic:process.env.PLAYBOUND_SMOKE_PASS==="1",multiPass:{active:false}}),
  'get-friends': () => ({ friends: [] }),
  'profile-picture': (_event, change) => change.bytes ? {error: change.bytes.length + " bytes of " + change.type + " at " + change.position}
    : {image: change.preset ? "https://playbound.test/avatars/" + change.preset + ".svg" : null},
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
  'create-party': (_event, { gameSlug, editionSlug, importedSlug } = {}) => ({
    party: { id: 'smoke-party', gameSlug, editionSlug, importedSlug },
  }),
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
// Simulate discovery on each OS without scanning the developer's machine.
if (process.env.PLAYBOUND_SMOKE_SETUP_OS) {
  const { firstRunComponents } = require('../../services/setupComponents');
  const os = process.env.PLAYBOUND_SMOKE_SETUP_OS;
  const report = {scans:0, selected:[], completed:[]};
  app.on('smoke:setup-report', fn => fn(report));
  handlers['get-first-run-setup'] = (_,opts) => ({
    show: !report.completed.length || opts?.force, os, components:firstRunComponents(os),
    gamesDir: os==="windows" ? "D:\\PlayBound\\Games" : "/home/player/Games",
  });
  handlers['complete-first-run-setup'] = (_,outcome) => {report.completed.push(outcome);return true;};
  if (process.env.PB_SETUP_PERSIST) {
    delete handlers["get-first-run-setup"];
    delete handlers["complete-first-run-setup"];
  }
  handlers['get-netbird-status'] = handlers['get-vigem-status'] = () => ({installed:false});
  handlers['scan-library-candidates'] = async (event, folder, id) => {
    report.scans++;
    if(process.env.PB_SETUP_WAIT && report.scans===1) {
      event.sender.send("library-scan-progress",id,{stage:"catalog",checked:63,total:250});
      await new Promise(resolve=>app.once("smoke:finish-scan",resolve));
    }
    if (os==="linux" && !folder) return {games:[],localScan:report.scans};
    return {localScan:report.scans,games:[
      ...["Portal 2","OpenTTD","Xonotic","The Battle for Wesnoth","Doom","0 A.D.","Quake","Freeciv"].map((title,i)=>({title,slug:"localgame-"+i})),
      ...Array.from({length:16},(_,i)=>({title:"Store game "+i,slug:"local:demo-"+i,provider:i%2?"Steam":"GOG",autoSource:"steam-local",uninstalled:true})),
      {slug:"unknown",title:"Possible game",review:true,reviewPath:"D:/Files/possible.exe"}
    ]};
  };
  handlers['add-scanned-games'] = async (event, slugs, id, scan) => {
    if(scan!==report.scans) throw Error("Review expired");
    report.selected=slugs;
    if(process.env.PB_SETUP_WAIT) {
      event.sender.send("library-import-progress",id,4,8);
      await new Promise(resolve=>app.once("smoke:finish-import",resolve));
    }
    return {added:slugs.map(slug=>({slug})),localCount:slugs.filter(s=>s.startsWith("local:")).length};
  };
  // Keep the simulation in progress until the test has captured that state.
  // Slow screenshot encoding must not race the overlay's auto-dismiss timer.
  const installed = new Promise(resolve => app.once('smoke:finish-driver-install', () => resolve({ ok: true })));
  handlers['install-vigem'] = () => installed;
  handlers['install-netbird'] = () => ({ ok: true });
}
// Settings › This PC as a Windows PC would show it. The real service runs over
// pretend programs; nothing on the host is installed, removed or started.
if (process.env.PLAYBOUND_SMOKE_SOFTWARE) Object.assign(handlers, require('./software-fixture')(appPath));
if (process.env.PLAYBOUND_HOSTING_PROMO) {
  handlers['workspace-request'] = (_event,input) => {
    if(input.path==='/api/geo/me')return {countryCode:'US',lat:34.7,lon:-86.6};
    if(input.path.startsWith('/api/hosting/availability'))return {region:'us-central',slots:[4,12]};
    return {subscription:null, shared:[]};
  };
  handlers['get-hosting-promo'] = () => ({
    planner:{online:true,games:[{key:'a:base',title:'OpenArena',name:'Base game',slug:'openarena',edition:'',genres:['Shooter'],panel:['maps','players','live','bots','world'],sample:{cores:1,ram:2,players:8,count:12,date:'2026-12-01'}},{key:'b:base',title:'Hedgewars',name:'Base game',slug:'hedgewars',edition:'',genres:['Strategy'],panel:['world']}],plans:[{tier:'basic',region:'us-central',label:'Dallas',packages:[{slots:4,price:800},{slots:12,price:2100}],sizes:{'a:base':[2,3,4,5,6,7,8]}},{tier:'pro',region:'us-central',label:'Dallas',packages:[{slots:4,price:1300},{slots:12,price:3500}],sizes:{'a:base':[2,3,4,5,6,7,8],'b:base':[2,3,4,5,6,7,8]}}]},
    places:[{key:'us-central',label:'US Central',lat:32.8,lon:-96.8,point:{x:379,y:256}}],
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
  // Never read the test runner's actual store libraries.
  require('../../services/steamLibraryCache').steamCache = async () => process.env.PLAYBOUND_SMOKE_IMPORT === "combined"
    ? {source:"steam-local",accountRef:"fixture",games:[
      {store:"Steam",id:"1",title:"Steam History",cached:true},
      {store:"Steam",id:"2",title:"Unverified Title",review:true,cached:true},
    ]} : null;
  const localStores = require('../../services/connectedStores');
  localStores.amazon = async () => null;
  localStores.readLocal = async () => process.env.PLAYBOUND_SMOKE_IMPORT === "combined" ? [
    {name:"galaxy.json", text: JSON.stringify({source:"galaxy",accountRef:"fixture",games:[
      {store:"GOG",id:"12",title:"Galaxy Adventure"},
      {store:"GOG",id:"12",title:"Galaxy Adventure"},
    ]})},
  ] : [];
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
if (process.env.PLAYBOUND_SMOKE_EDITIONS) {
  handlers["get-cloud-library"] = (_, scope) => ({
    entries: scope === "editions" ? [{
      gameSlug: fixture.slug, baseOwned: process.env.PLAYBOUND_SMOKE_BASE_OWNED !== "0", saved: true,
    }] : [],
    savedEditionsByGame: process.env.PLAYBOUND_SMOKE_CATALOG ? { [fixture.slug]: ["community"] } : {},
  });
}
if (process.env.PLAYBOUND_SMOKE_FRIEND_VIEW === "1") {
  // Use the local HTTPS image fixtures so the companion's image policy is exercised offline.
  const games = Array.from({length: 40}, (_, i) => ({
    ...fixture, slug: "picker-" + i, title: "Picker game " + i,
    coverImage: "https://playbound.test/avatars/" + (i === 0 ? "arcade" : "alien") + ".svg",
  }));
  games[2] = fixture; // Shared with the invite flow in the Play tab.
  handlers["get-catalog"] = () => games;
  handlers["get-installed"] = () => [{...games[0], coverImage: "https://playbound.test/avatars/missing-art.svg"}];
  handlers["get-cloud-library"] = () => ({entries: [{gameSlug: games[1].slug}]});
}
if(process.env.PLAYBOUND_SMOKE_SHELF==="1"){
 const games=["xonotic","supertux","warzone-2100","endless-sky","naev","shattered-pixel-dungeon","battle-for-wesnoth","supertuxkart","zero-k","openttd","mindustry","0ad"].map((slug,i)=>({
   ...fixture,slug,title:slug.split("-").map(p=>p[0].toUpperCase()+p.slice(1)).join(" "),installed:true,exe:"fixture.exe",dir:root,
   features:["Online Multiplayer"],hasServerBrowser:true,lastPlayed:new Date(Date.now()-86400000*i).toISOString(),
   coverImage:require("node:url").pathToFileURL(path.resolve(__dirname,"../../../platform/public/games",slug,"cover.webp")).href
 }));
 if(process.env.PLAYBOUND_SMOKE_HERO==="1"){
   Object.assign(games[0],{title:"Xonotic",blurb:"Arena combat."});
   Object.assign(games[1],{title:"The Very Long Name of a Multiplayer Game and Its Really Long Special Edition",blurb:"A long description with several lines. ".repeat(12)});
   Object.assign(games[2],{coverImage:null,title:"No art",features:[],blurb:"",isMultiplayer:false});
 }
 handlers["scan-library-candidates"]=()=>new Promise(resolve=>setTimeout(()=>resolve([]),500));
 handlers["owned-store-library"]=()=>({games:[]});
 handlers["local-store-libraries"]=()=>[];
 if(process.env.PLAYBOUND_SMOKE_COUCH_CODE==="1"){
   const session = require("./party-versions-fixture")(root,"showcase");
   Object.assign(handlers,session,{"get-party-sync":()=>{
     const data=session["get-party-sync"]();
     const party=data.myParties[0];
     party.name="Couch co-op";
     party.gameTitle="SuperTuxKart";
     party.gameSlug="supertuxkart";
     party.hostMode="couch";
     party.couch={enabled:true,status:"ready",joinCode:"DEMO42",joinUrl:"https://example.invalid/c/DEMO42"};
     party.actions.couch=party.couch;
     return data;
   }});
 }
 if(process.env.PLAYBOUND_SMOKE_BACKUPS==="1"){
   games.find(g=>g.slug==="openttd").cloudSavesSupported=true;
   handlers["saves-list"]=()=>({supported:true,snapshots:[1,3].map(day=>({
     id:"sample-"+day,createdAt:new Date(Date.now()-day*86400000).toISOString(),files:3,bytes:524288*day,reason:"manual"
   }))});
   handlers["saves-sync-status"]=()=>({supported:true,signedIn:true,decision:{
     action:"conflict",reason:"Both copies have changed since the last sync. Choose which save to keep."
   }});
 }
 if(process.env.PLAYBOUND_SMOKE_REVISION==="1") {
   const coverImage=require("node:url").pathToFileURL(path.resolve(__dirname,"../../../platform/public/games/openra/cover.webp")).href;
   handlers["get-game-detail"]=()=>({...detail(),title:"OpenRA",coverImage,blurb:"Command a base, scout enemy territory and take the fight online.",screenshots:[coverImage],approxSize:"350 MB"});
   let inputLinks=[];
   handlers["linked-accessories"]=(_e,change)=>{
     if(change?.action==="link")inputLinks.push(change.device);
     if(change?.action==="unlink")inputLinks=inputLinks.filter(link=>link.key!==change.key);
     return inputLinks;
   };
   const linkedPcs=[{deviceId:"studio-12345",name:"Studio laptop",platform:"Windows",lastSeenAt:new Date().toISOString(),capabilities:{remotePlayHost:true}},
     {deviceId:"offline-12345",name:"DESKTOP-EXAMPLE",platform:"windows",lastSeenAt:new Date(Date.now()-86400000).toISOString(),capabilities:{remotePlayHost:true}}];
   const streamingFixture=process.env.PLAYBOUND_SMOKE_STREAMING==="1";
   handlers["remote-play-list-devices"]=()=>({ok:true,nativeStreamingAvailable:streamingFixture,devices:linkedPcs});
   if(streamingFixture){
     linkedPcs[0].platform="windows";
     linkedPcs[0].capabilities.rubylightHost=true;
     let bound=[],hosts=[];
     globalThis.streamAttempts=[];
     globalThis.streamConnects=0;
     handlers["remote-play-request"]=(_e,opts)=>{
       globalThis.streamAttempts.push({opts,linked:bound.includes(opts.hostDeviceId)});
       return {ok:true};
     };
     handlers["native-streaming"]=(_e,action,params)=>{
       if(action==="status"||action==="clientStatus")return {ok:true,supported:true,command:"PlayBound.exe --playbound-stream",host:hosts,client:bound,clientInstalled:true,hostRunning:true};
       if(action==="setupHost")hosts=[params.deviceId];
       if(action==="connect"){globalThis.streamConnects++;bound=[params.deviceId];}
       if(action==="discover")return {ok:true,hosts:[{name:"Studio host",id:"paired-host"}]};
       if(action==="bind"&&params.host==="paired-host"&&params.deviceId==="studio-12345")bound=[params.deviceId];
       if(action==="guest")return {ok:false,error:"Test invitation rejected"};
       return {ok:true};
     };
   }
   handlers["remote-play-rename-device"]=(_e,deviceId,name)=>{
     const pc=linkedPcs.find(row=>row.deviceId===deviceId);
     if(!pc||name==="fail")return {ok:false,error:"fixture"};
     pc.name=name;
     return {ok:true,name};
   };
   handlers["couch-state"]=()=>({active:false});
   games[0].covers=[games[0].coverImage];
   games[0].coverImage=null;
 }
 const rct=games.find(g=>g.slug==="supertux");
 Object.assign(rct,{slug:"rollercoaster-tycoon",title:"RollerCoaster Tycoon",editionSlug:"openrct2",
   editions:[{slug:"openrct2",name:"OpenRCT2",isDefault:true,type:"enhanced"}],
   installedEditions:[{editionSlug:"openrct2",editionName:"OpenRCT2",exe:"fixture.exe",dir:root}]});
 const multi=games.find(g=>g.slug==="naev");
 Object.assign(multi,{slug:"openra",title:"OpenRA",editionSlug:"combined-arms",
   editions:[{slug:"combined-arms",name:"Combined Arms"}],
   installedEditions:[{editionSlug:"combined-arms",editionName:"Combined Arms",exe:"mod.exe",dir:root},
     {editionSlug:"official",editionName:"OpenRA (Official)",exe:"RedAlert.exe",dir:root}]});
 if(process.env.PLAYBOUND_SMOKE_LARGE==="1"){
   handlers["get-live-stats"]=()=>({byGame:games.map(g=>({slug:g.slug,playingNow:1}))});
   for(let i=games.length;i<(process.env.PLAYBOUND_SMOKE_SIZE==="1000" ? 1000 : 255);i++) games.push({
     ...fixture, slug:"catalog-"+i, title:"Catalog game "+i, hasServerBrowser:true,
     installed:i<100, exe:"fixture.exe", dir:root, features:["Online Multiplayer","Controller"],
     genres:["Strategy","Genre "+(i%24)], tags:["Test "+i],
   });
   if(process.env.PLAYBOUND_SMOKE_CATALOG) {
     Object.assign(games.find(g=>g.slug==="catalog-20"),{publishedAt:"2026-12-20T00:00:00.000Z",releaseYear:1999});
     Object.assign(games.find(g=>g.slug==="catalog-21"),{createdAt:"2026-12-01T00:00:00.000Z",releaseYear:2025});
   }
 }
 handlers["get-installed"]=()=>games.slice(0,100);
 handlers["get-game-detail"]=(_event,slug)=>games.find(game=>game.slug===slug) || detail();
 handlers["set-openmw-pack"]=(_event,game,ed,slug,enabled)=>{
   if(game!=="sample" || ed!=="custom" || slug!=="sample-content")throw Error("Wrong mod target");
   return {packEnabled:enabled};
 };
 multi.installedEditionSlug = "combined-arms";
 const listEditions=handlers["get-editions"];
 handlers["get-editions"]=(event,slug)=>slug!=="openra"?listEditions(event,slug):({editions:[{
   gameSlug:slug,editionSlug:"combined-arms",editionName:"Combined Arms",
   installConfig:{playbound_installer:{fixes:{editionChoice:{
     base:"official",platforms:["windows","linux","macos"],label:"Test alternate",detail:"Separate build."
   }}}}
 }]});
 handlers["prefer-edition"]=(_event,slug,id)=>{
   if(slug!==multi.slug||!multi.installedEditions.some(ed=>ed.editionSlug===id))throw Error("Invalid preference");
   multi.installedEditionSlug=id;
   return id;
 };
 handlers["get-catalog"]=()=>games;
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
   handlers["create-party"]=(_event,body)=>({party:{...fixtureParty,gameSlug:body.gameSlug,capacity:{cap:4,poolAvailable:17,poolTotal:18}}});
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
if (process.env.PLAYBOUND_SMOKE_CAMPAIGN) {
  handlers["campaign-mission"]=(_event,input)=>{
    if(!input)return {enabled:true,startable:[],routes:["coop-serpulo"]};
    throw Error("The fixture cannot start a real room");
  };
  const event={id:"688000000000000000000002",title:"Northline",gameSlug:"smoke-fixture",eventType:"campaign",status:"live",
    startsAt:"2030-01-01T20:00:00Z",endsAt:"2030-01-06T20:00:00Z",description:"Only one rail line crosses the mountains."};
  const campaign={name:event.title,revision:2,next:1,
    template:{theme:"operations",section:"Operations desk",log:"Field reports",stats:"Battle report",next:"Next operation"},
    teams:[{team:"Northwatch",members:["Avery"],wins:1},{team:"Westguard",members:["Lee"],wins:0}],
    chapters:[{name:"Beacon Hill",startsAt:event.startsAt,complete:true,winner:"Northwatch",recap:"Northwatch took Beacon Hill.",
      stats:[{team:"Northwatch",name:"Avery",kills:8,losses:3}]},
      {name:"The rail crossing",briefing:"Keep the trains moving.",startsAt:"2030-01-02T20:00:00Z",stats:[]}]};
  const demoPath=path.join(root,"local-story.json");
  const sample=fs.existsSync(demoPath)?JSON.parse(fs.readFileSync(demoPath,"utf8")):null;
  if(sample){
    if(!sample.sampleCampaign || sample.event.id!==event.id)throw Error("Wrong demo");
    Object.assign(event,sample.event);
    Object.assign(campaign,sample.campaign);
  }
  const cupPath=path.join(root,"local-cup.json");
  const cup=fs.existsSync(cupPath)?JSON.parse(fs.readFileSync(cupPath,"utf8")):null;
  handlers["get-events"]=()=>({events:cup?[event,cup.event]:[event]});
  handlers["get-event-detail"]=(_,id)=>cup&&id===cup.event.id?cup:({event,campaign,game:sample?.game||{slug:event.gameSlug,title:"Strategy fixture"},campaignArt:sample?.campaignArt,canEditStory:true,sampleCampaign:true});
  handlers["save-campaign-story"]=(_,id,edit)=>{
    if(id!==event.id || edit.index!==0 || edit.field!=="recap" || edit.revision!==campaign.revision)throw Error("Wrong campaign");
    campaign.chapters[0].recap=edit.text;
    campaign.revision++;
    return campaign;
  };
}
if (localTransfer) {
  const temp = JSON.parse(fs.readFileSync(path.join(__dirname,"../../dist/preview-checks/local-accounts.json"),"utf8"));
  if (!temp.email[0].endsWith("@example.invalid") || !/^[a-f0-9]{64}$/.test(temp.deviceToken)) throw Error("Expected a local receiver");
  account.userId = process.env.PB_TRANSFER_OWNER;
  handlers['get-editions'] = () => ({editions:[{ gameSlug:fixture.slug,editionSlug:"combined-arms",editionName:"Combined Arms",
    editionId:"combined-arms",platforms:["Windows"],features:[],tags:[],genres:["Strategy"],requiresBaseGame:true,installMethod:"official_download"}]});
  handlers['get-party-sync'] = async () => {
    const response = await loopbackFetch("http://127.0.0.1:3216/api/party-sync", {redirect:"error",headers:{authorization:"Bearer "+temp.deviceToken}});
    if (!response.ok) throw Error("Local party sync failed "+response.status);
    return response.json();
  };
}
if (process.env.PLAYBOUND_SMOKE_ALL_STORES==="1") {
  const friends=["Taylor","Lou","Jess"].map((username,i)=>({username,id:String(i+1),presence:{status:i===2?'offline':'online'},sharedGames:[{slug:'xonotic',title:'Xonotic'}]}));
  handlers["get-friends"]=()=>({friends});
  handlers["get-party-sync"]=()=>({friends,incoming:[],outgoing:[],myParties:[],discoverable:[]});
  handlers["get-cloud-library"]=()=>({entries:[{gameSlug:'remote-example',title:'Remote Example'}]});
  handlers["store-devices"]=()=>({devices:[]});
  handlers["owned-store-library"]=()=>({accounts:[],libraries:[
    {source:"heroic-epic",games:[{title:"Celeste",store:"Epic",id:"celeste",epicArtifact:"store:item:celeste"},{title:"Deus Ex",store:"Epic",id:"deusex",catalogSlug:"deus-ex"}]},
    {source:'steam',games:[{title:'Half-Life 2',id:'220',store:'Steam'}, {title:'OpenRA',id:'100',store:'Steam',catalogSlug:'openra'}]},
    {source:'galaxy',games:[{title:'Half-Life 2',id:'220',store:'Steam'}, {title:'Deus Ex',id:'400',store:'GOG',catalogSlug:'deus-ex'}]},
  ]});
  // The device may also contain a cache. Opening Owned must not upload it.
  handlers["local-store-libraries"]=()=>[{name:"epic-reviewed.json",text:JSON.stringify({
    source:"epic-reviewed",games:[{title:"Unverified title",store:"Epic",id:"sample",epicArtifact:"namespace:product:sample"}]
  })},{name:"legendary_library.json",text:JSON.stringify({
    library:[{title:"Celeste",app_name:"celeste"},{title:"Deus Ex",app_name:"deusex"}]
  })}];
}
if(process.env.PLAYBOUND_SMOKE_HERO==="1"){
  handlers["clear-launcher-token"]=()=>{account.connected=false;delete account.userId;delete account.username;};
  handlers["campaign-mission"]=(_event,input)=>{
    if(!input)return {enabled:false};
    if(input.action!=="preview")throw Error("The preview cannot start a room");
    return {card:{key:input.key},theme:"signals",achievements:[
      {name:"Mail call",description:"Finish your first map.",tier:"bronze",glyph:"rocket"}
    ],chapters:["Oasis","Battery","Gold Rush","Radar","Fuel Dump"].map((name,i)=>({
      name,sides:["Falcon","Hawk"].map((team,j)=>({
        art:"dead-letter",chapter:i+1,title:name,sender:"Dispatch",recipient:"Ace",story:"Intercept the convoy.",
        orders:[{team,role:j?"Attack":"Defend",goal:(j?"Capture ":"Protect ")+name,steps:["Move forward."],tip:"Stay together."}],
        rule:"One map."
      }))
    }))};
  };
  let steam=null, sharing="public";
  handlers["gaming-profile"]=(_event,action)=>action?.action==="steam"
    ? {steam:steam={steamId:"76561190000000001",games:17,minutes:80,updated:Date.now(),top:[{title:"Fixture",minutes:80}]}}
    : action?.action==="connection" && action.operation==="disconnect" ? {steam:steam=null}
    : action?.action==="sharing"
    ? {sharing:sharing=action.sharing}
    : {steam,accounts:steam?[{id:"fixture",revision:0,source:"steam",steamId:steam.steamId,count:17,library:true}]:[],sharing,imports:[{store:"steam",count:17}],stats:{
      games:1,total:3600000,sessions:2,parties:1,best:1,tiers:{platinum:0,gold:0,silver:1,bronze:0},
      library:[{slug:"xonotic",title:"Xonotic",total:3600000,sessions:2,last:1,earned:1}],
      style:{title:"Professional Corner Inspector",genres:[{genre:"FPS",ms:3600000}]},
      medals:[{gameSlug:"xonotic",tier:"silver",glyph:"fire",name:"Back on track",description:"Win a duel after a loss.",label:"Northline",campaign:true}]
    }};
}
if (process.env.PLAYBOUND_SMOKE_WEB_GAME === "1") {
  // Use the actual bundled entries and main-process detail resolution offline.
  delete handlers["get-game-detail"];
  handlers["get-catalog"] = () => require("../../catalog").filter(g => ["poolsim", "librecorsa"].includes(g.slug))
    .map(g => ({...g, instantPlay: Boolean(require("../../services/webPages").browserPlayUrl(g))}));
  handlers["get-cloud-library"] = () => ({entries:[{gameSlug:"poolsim",saved:true}]});
}
if (libraryRestart) delete handlers["get-installed"];
const handle = ipcMain.handle.bind(ipcMain);
if (process.env.PLAYBOUND_SMOKE_CATALOG) {
  handlers["get-catalog-ratings"] = (_event, mode) => ({ hasProfile: true, ratings: mode === "games"
    ? { "catalog-15": "Absolute Overkill", "catalog-16": "Game On", "catalog-17": "Make Some Room" }
    : { "smoke-fixture/editions/community": "Might Chug" } });
}
if (process.env.PLAYBOUND_SMOKE_GRAPHICS) {
  handlers['get-hardware-defaults'] = () => ({ profiles: ['Balanced'] });
  let enabled = false;
  handlers['get-graphics-enhancement'] = () => ({ recipe: { wrapper: 'dgvoodoo', api: 'd3d9', arch: 'x86' }, enabled });
  handlers['set-graphics-enhancement'] = (_event, _slug, _edition, value) => ({ enabled: (enabled = value) });
}
if (process.env.PLAYBOUND_SMOKE_DEVICE === "1") {
  const receivers = [{device:"one",name:"Office",os:"Windows"},{device:"two",name:"Living room",os:"Linux"}];
  let pending;
  handlers["install-on-device"] = (_event, action, data) => {
    if (action === "devices") return {devices:receivers};
    if (action === "send" && data.device === "two" && data.gameSlug === fixture.slug && !data.editionSlug) {
      pending = {id:"ticket",gameSlug:data.gameSlug,intent:"install",title:fixture.title,expiresAt:new Date(Date.now()+120000)};
      return {id:pending.id};
    }
    if (action === "cancel" && data.id === pending?.id) { pending=null; return {phase:"cancelled"}; }
    throw Error("Wrong device or game");
  };
  handlers["pc-transfer-response"] = (_event,id,action) => {
    if (!pending || pending.id !== id) return null;
    return {...pending,phase:action==="receive"?"received":action==="accept"?"opening":action};
  };
}
ipcMain.handle = (name, listener) => handle(name, name === 'get-bootstrap-state'
  ? async (...args) => ({ ...await listener(...args), ...(process.env.PLAYBOUND_PREVIEW_HOME==="1"?{localMachinePilot:true}:{}), catalog: process.env.PLAYBOUND_SMOKE_SHELF==="1" || process.env.PLAYBOUND_SMOKE_WEB_GAME==="1"?handlers["get-catalog"]():[detail()], account, recent: [] })
  : handlers[name] || listener);
require(path.join(appPath, "bootstrap.js"));

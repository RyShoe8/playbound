const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createExperience,key,preferences,profile,windowTarget}=require("./playExperience");
const {gameplayWindowPath}=require("./main/gameplayPresence");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");

test("all reviewed handoffs preserve the game path for store windows and the PID for direct starts",()=>{
  const handoffs=require("../../platform/src/lib/data/gameplayHandoffs.json");
  for(const [slug,image] of Object.entries(handoffs)){
    const executable=path.resolve("Game folder",image.toUpperCase());
    const launch={child:{pid:42},executable,probeGameplayClient:true,gameplayClients:[image]};
    const storePath=gameplayWindowPath(executable,image);
    assert.deepEqual(windowTarget(slug,null,storePath),{pid:0,exe:executable});
    assert.deepEqual(windowTarget(slug,launch),{pid:42,exe:executable});
    assert.equal(gameplayWindowPath(image,image),null);
  }
});

test("a sibling client can own the window but the sign-in process cannot",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"playbound-window-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const executable=path.join(root,"Sign In.exe");
  const image="Reviewed Game.exe", client=path.join(root,image);
  const launch={child:{pid:17},executable,gameplayClients:[image],probeGameplayClient:true};
  fs.writeFileSync(executable,"fixture");
  assert.deepEqual(windowTarget("demo",launch),{pid:0,exe:null});
  fs.writeFileSync(client,"fixture");
  assert.equal(gameplayWindowPath(executable,image),client);
  assert.deepEqual(windowTarget("demo",launch),{pid:0,exe:client});
  for (const unsafe of ["../Reviewed Game.exe",client,"*.exe","game.exe -flag"]) {
    assert.equal(gameplayWindowPath(executable,unsafe),null);
  }
  assert.deepEqual(windowTarget("demo",{...launch,probeGameplayClient:false}),{pid:17,exe:executable});
  assert.deepEqual(windowTarget("demo",{...launch,custom:true}),{pid:17,exe:executable});
  fs.unlinkSync(client);
  fs.mkdirSync(client);
  assert.deepEqual(windowTarget("demo",launch),{pid:0,exe:null});
});
test("a missing game client never exposes the patcher in the switcher, preview or FPS meter",async()=>{
  const launch={child:{pid:23},executable:path.resolve("Patcher.exe"),gameplayClients:["UninstalledFixture.exe"],probeGameplayClient:true};
  const xp=createExperience({loadSettings:()=>({}),saveSettings:()=>{},entry:()=>null,installed:()=>({}),
    windowForGame:()=>null,queue:()=>[],screen:()=>null,launches:()=>new Map([["demo",launch]])});
  xp.start("demo","official");
  assert.equal((await xp.command("status")).sessions[0].focus,false);
  assert.equal(await xp.command("focus",{slug:"demo"}),false);
  assert.equal(await xp.command("fps",{slug:"demo"}),null);
  assert.ok(!await xp.command("preview",{slug:"demo"}));
  xp.end("demo");
  assert.deepEqual((await xp.command("status")).sessions,[]);
});

test("defaults and invalid profiles fail back to native display",()=>{
  assert.equal(preferences().quiet,true);
  assert.equal(preferences().hold,false);
  assert.equal(profile({display:"-file",monitor:999}).display,"native");
  assert.throws(()=>key("../game","official"));
});
test("edition-specific choices, queue hold and last working profile",async t=>{
  const s={},events=[];
  const xp=createExperience({loadSettings:()=>s,saveSettings:()=>{},entry:()=>null,installed:()=>({demo:{title:"Demo"}}),
    windowForGame:()=>({isDestroyed:()=>false,isFullScreen:()=>false,webContents:{send:(_,data)=>events.push(data)}}),
    screen:()=>({getAllDisplays:()=>[]}),launches:()=>new Map()});
  let now=1000;t.mock.method(Date,"now",()=>now);
  const id={slug:"demo",edition:"classic"};
  await xp.command("preferences",{hold:true});
  await xp.command("profile",{...id,quiet:"normal",display:"fit"});
  assert.equal(xp.quiet("demo","classic"),false);
  assert.equal(xp.quiet("demo","official"),true);
  s.launchOptions={"demo:classic":{wide:true}};
  xp.start("demo","classic",true);
  await Promise.resolve(); // The asynchronous window probe resolves before normal exit.
  s.launchOptions={"demo:classic":{wide:false}};
  assert.ok(xp.holding());
  now+=90000;xp.end("demo");xp.end("demo");
  assert.equal(xp.holding(),false);
  assert.equal(s.localPlayHistory["demo:classic"].plays,1);
  await xp.command("profile",{...id,display:"fill"});
  assert.equal((await xp.command("restore",id)).profile.display,"fit");
  assert.equal(s.launchOptions["demo:classic"].wide,true);
  assert.deepEqual(events.map(x=>x.phase||x.type),["pulse-activity","running","pulse-activity","ended"]);
  await assert.rejects(xp.command("profile",{slug:"missing"}));
});
test("Pulse emits only preference transitions and keeps the lightweight getter cached",async()=>{
  let settings={playExperience:{pulse:false}},reads=0;
  const events=[];
  const xp=createExperience({
    loadSettings:()=>{reads++;return structuredClone(settings);}, saveSettings:s=>{settings=s;},
    windowForGame:()=>({isDestroyed:()=>false,webContents:{send:(_,event)=>events.push(event)}})
  });
  for(const pulse of [undefined,true,null,0,"false"])assert.equal(preferences({pulse}).pulse,true);
  assert.equal(xp.prefs().pulse,false);
  for(let i=0;i<5;i++)assert.equal(await xp.command("pulse-enabled"),false);
  assert.equal(reads,2);
  for(const patch of [{hold:true},{pulse:false},{pulse:true},{rate:10},{pulse:true},{pulse:false}]){
    const saved=await xp.command("preferences",patch);
    assert.equal(await xp.command("pulse-enabled"),saved.pulse);
    assert.equal(xp.pulseEnabled(),saved.pulse);
  }
  assert.deepEqual(events,[{type:"pulse-preference",enabled:true},{type:"pulse-preference",enabled:false}]);
  assert.equal(settings.playExperience.hold,true);
  assert.equal(settings.playExperience.rate,10);
});

test("only confirmed gameplay defers optional jobs, coalescing until opt-out or the last exit",async()=>{
  const settings={playExperience:{hold:true}},events=[];
  const xp=createExperience({loadSettings:()=>settings,saveSettings:()=>{},launches:()=>new Map(),
    windowForGame:()=>({isDestroyed:()=>false,isFullScreen:()=>false,webContents:{send:(_,e)=>events.push(e)}})});
  let scans=0;
  const scan=()=>scans++;
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  xp.prepare("cancelled");xp.end("cancelled");
  assert.equal(xp.deferDuringPlay(scan),false);
  xp.start("local");xp.start("store",null,true);
  assert.equal(xp.deferDuringPlay(scan),true);
  assert.equal(xp.deferDuringPlay(scan),true);
  xp.end("local");xp.end("local");
  await flush();
  assert.equal(scans,0);
  assert.equal(xp.transfer.pulseActive(),true);
  await xp.command("pause",{paused:true});
  await xp.command("preferences",{pulse:false});
  await flush();
  assert.equal(scans,1);
  assert.equal(xp.deferDuringPlay(scan),false);
  assert.equal(xp.holding(),true);
  await xp.command("preferences",{pulse:true});
  assert.equal(xp.deferDuringPlay(scan),true);
  xp.end("store");
  await flush();
  assert.equal(scans,2);
  assert.equal(xp.transfer.paused(),true);
  assert.equal(xp.transfer.pulseActive(),false);
  assert.equal(xp.holding(),false);
  assert.deepEqual(events.filter(e=>e.type==="pulse-activity").map(e=>e.playing),[true,false]);
});
test("device metrics use sample deltas, excluding the idle share",()=>{
  const {cpuPercent,sampleCPU}=require("./playExperience");
  const sample=(user,idle)=>sampleCPU([{times:{user,idle,nice:0,sys:0,irq:0}}]);
  assert.equal(cpuPercent(sample(100,200),sample(120,280)),20);
  assert.equal(cpuPercent(sample(100,200),sample(100,200)),null);
});

test("quiet handoffs respect the selected edition and never guess unknown vendor names",()=>{
  const {vendorFor}=require("./playExperience");
  const game={store:"ea",editions:{default:{editionName:"Ubisoft Connect"},second:{store:"GOG"},other:{editionName:"Unknown"}}};
  assert.equal(vendorFor(game),"ubisoft");
  assert.equal(vendorFor(game,null,"second"),"gog");
  assert.equal(vendorFor(game,null,"other"),"none");
  assert.equal(vendorFor({provider:"Battle.net"}),"blizzard");
  assert.equal(vendorFor({provider:"Steam"}),"none");
});

test("controller shortcut and Pulse track only one explicit native session and release on exit",async t=>{
  const settings={},events=[];
  const record={version:"1"};
  const metrics=require("./gameMetrics");
  t.mock.method(metrics,"presentMon",async()=>"tool");
  const xp=createExperience({
    loadSettings:()=>settings,saveSettings:()=>{},windowForGame:()=>null,queue:()=>({}),
    entry:()=>null,installed:()=>({demo:{editions:{blue:record}}}),
    screen:()=>({getAllDisplays:()=>[],getPrimaryDisplay:()=>({size:{width:1920,height:1080},scaleFactor:1})}),
    launches:()=>new Map([["demo",{child:{pid:321}}]]),
    centerFactory:(pid,code)=>{events.push([pid,code]);return ()=>events.push("stop input");},
    hudFactory:(tool,pid,opts,done)=>{
      if(opts.mode==="fps")queueMicrotask(()=>done(null,"Tracing blocked"));
      events.push([tool,pid,opts.mode]);
      const close=()=>{events.push("stop HUD");done({fps:62,measuredMs:12000});};
      close.update=next=>events.push(["configure",next]);
      return close;
    }
  });
  const id={slug:"demo",edition:"blue"};
  await xp.command("preferences",{centerButton:260});
  xp.start("demo","blue",false,null,true);
  assert.deepEqual(events,[]);
  await assert.rejects(xp.command("hud",{...id,mode:"graph"}),/tracked/);
  xp.end("demo",100);
  xp.start("demo","blue");
  assert.deepEqual(events,[[321,260]]);
  await xp.command("profile",{...id,alerts:"off",centerDisabled:true});
  assert.equal(xp.shouldNotify({type:"party_invite"}),false);
  assert.equal(events.at(-1),"stop input");
  let finish;
  const measure=t.mock.method(metrics,"sampleFps",()=>new Promise(resolve=>{finish=resolve;}));
  const manual=xp.command("fps",id),duplicate=xp.command("fps",id);
  await assert.rejects(xp.command("hud",{...id,mode:"graph"}),/sample to finish/);
  finish(60);
  assert.deepEqual(await Promise.all([manual,duplicate]),[60,60]);
  assert.equal(measure.mock.callCount(),1);
  await xp.command("hud",{...id,mode:"fps"});
  assert.equal((await xp.command("metrics")).hudProblems.demo,"Tracing blocked");
  assert.equal((await xp.command("status")).sessions[0].hudProblem,"Tracing blocked");
  await xp.command("hud",{...id,mode:"graph"});
  assert.deepEqual((await xp.command("metrics")).hudProblems,{});
  assert.deepEqual(events.at(-1),["tool",321,"graph"]);
  assert.equal((await xp.command("status")).hud.slug,"demo");
  const opts={mode:"details",corner:"bottom-left",opacity:60,color:"gold"};
  await xp.command("hud",{...id,...opts});
  assert.deepEqual(events.at(-1),["configure",opts]);
  assert.deepEqual((await xp.command("status")).hud,{slug:"demo",...opts});
  await xp.command("hud",{...id,mode:"fps",opacity:1,color:"invalid"});
  assert.deepEqual(events.at(-1),["configure",{mode:"fps",corner:"top-right",opacity:80,color:"ice"}]);
  assert.equal(events.filter(e=>e==="stop HUD").length,0);
  xp.end("demo");
  assert.equal(events.at(-1),"stop HUD");
  assert.equal(xp.shouldNotify({type:"party_invite"}),true);
  assert.equal((await xp.command("last-metrics",id)).fps,62);
  assert.equal(await xp.command("last-metrics",{slug:"demo"}),null);
  record.version="2";
  assert.equal(await xp.command("last-metrics",id),null);
  xp.stopHud(true);
  record.version="1";
  assert.equal(await xp.command("last-metrics",id),null);
});

test("Control Center keeps the installed edition when a cached catalog is incomplete", async () => {
  const meta = { title: "Demo", editions: {} };
  const record = { editionName: "Local build", coverImage: "https://example.com/local.jpg" };
  const xp = createExperience({
    loadSettings: () => ({}), saveSettings: () => {}, windowForGame: () => null, queue: () => ({}),
    entry: () => meta, installed: () => ({ demo: { editions: { blue: record } } }),
    launches: () => new Map(),
  });
  xp.start("demo", "blue");
  try {
    const status = async () => (await xp.command("status")).sessions[0];
    assert.equal((await status()).editionName, record.editionName);
    assert.equal((await status()).poster, record.coverImage);
    meta.editions = [null, { slug: "other", name: "Red" }, {
      editionSlug: "blue", editionName: "Blue", linkedArt: { poster: "https://example.com/blue.jpg" }
    }];
    assert.equal((await status()).editionName, "Blue");
    assert.equal((await status()).poster, "https://example.com/blue.jpg");
  } finally {
    xp.end("demo");
  }
});

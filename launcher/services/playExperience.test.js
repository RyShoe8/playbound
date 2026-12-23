const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createExperience,key,preferences,profile}=require("./playExperience");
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

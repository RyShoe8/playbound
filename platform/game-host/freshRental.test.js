import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { customerIsolationLaunch, privateSourceBinary } from "./customerIsolation.js";

const home = "/var/lib/playbound-host";
const id = "c".repeat(24);
const password = "a".repeat(32);
const cases = [
  ["core-keeper",1300,"/usr/bin/xvfb-run"],
  ["open-fortress",27150,"runtime/srcds_linux"],
  ["barotrauma",27220,"DedicatedServer"],
  ["necesse",14160,"jre/bin/java"],
  ["space-station-14",1212,"runtime/Robust.Server"],
  ["rimworld-together",25590,"RTServer"],
  ["counter-strike-2",27030,"game/bin/linuxsteamrt64/cs2"],
  ["team-fortress-2",27015,"srcds_linux64"],
  ["counter-strike-source",27060,"srcds_linux"],
  ["factorio",34197,"bin/x64/factorio"],
  ["terraria",7870,"1458/Linux/TerrariaServer.bin.x86_64"],
  ["openra",1234,"OpenRA.Server"],
  ["openhv",1255,"OpenHV.Server"],
  ["earth-2140-trilogy",1275,"OpenE2140"],
  ["xonotic",26000,"xonotic-linux64-dedicated"],
];

for (const [game, port, binary] of cases) {
  test(game + " prepares only an untouched private room", t => {
    // No sudo, game processes, or access to production folders.
    t.mock.method(childProcess, "execFileSync", () => { throw Error("No migration journal"); });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    const root = path.join(home,game==="earth-2140-trilogy"?"earth-2140-servers":game+"-servers","pb-"+id);
    const openRaMod = {openra:"ra",openhv:"hv","earth-2140-trilogy":"e2140"}[game];
    let existing = null;
    t.mock.method(fs,"lstatSync", file => {
      if (file === existing) return {};
      throw Object.assign(Error("missing"), {code:"ENOENT"});
    });
    const data = path.posix.join(home,"core-keeper-servers","pb-"+id,"data");
    const args = game === "core-keeper" ? ["-a","--","/opt/playbound-host/games/core-keeper/CoreKeeperServer","-batchmode","-ip","0.0.0.0","-port",String(port),"-maxplayers","6","-datapath",data,"-logfile",data+"/server.log"]
      : game === "open-fortress" ? ["-game","open_fortress","-norestart","-strictportbind","-nohltv","-ip","0.0.0.0","-port",String(port),"+clientport",String(port+1000),"+exec","playbound-managed.cfg","+map","dm_2fort","+maxplayers","6","+mp_timelimit","0"]
      : game === "necesse" ? ["-jar","/opt/playbound-host/games/necesse/Server.jar","-nogui","-world","PlayBound","-port",String(port),"-slots","6","-datadir",root,"-pausewhenempty","0"]
      : ["space-station-14","rimworld-together","barotrauma"].includes(game) ? []
      : openRaMod ? ["--server","Game.Mod="+openRaMod,"Server.Name=Private","Server.ListenPort="+port,"Server.AdvertiseOnline=False","Server.EnableSingleplayer=False","Server.LockBots=False","Server.OrderLatency=5"]
      : game === "team-fortress-2" ? ["-game","tf","-dedicated","-norestart","+ip","0.0.0.0","+map","ctf_2fort","+maxplayers","6","-port",String(port),"+hostname","Private","+rcon_password",password]
      : game === "counter-strike-source" ? ["-game","cstrike","-strictportbind","+clientport",String(port+1000),"-nohltv","-norestart","+ip","0.0.0.0","-port",String(port),"+map","de_dust2","-maxplayers","6","+mp_timelimit","0","+hostname",'"Private"',"+rcon_password",password]
      : game === "counter-strike-2" ? ["-dedicated","-usercon","+ip","0.0.0.0","+rcon_password",password,"+map","de_dust2","-port",String(port),"-maxplayers","6","+hostname","Private"]
      : game === "factorio" ? ["--config",path.join(root,"config.ini"),"--start-server",path.join(root,"saves","save.zip"),"--server-settings",path.join(root,"server-settings.json"),"--port",String(port),"--bind","0.0.0.0"]
      : game === "terraria" ? ["-port",String(port),"-maxplayers","6","-world",path.join(root,"Worlds","world.wld"),"-autocreate","2","-worldname","Private","-noupnp"]
      : ["+port",String(port),"+hostname","Private","+sv_public","1","+set","rcon_secure","0","+set","rcon_password",password,"+maxplayers","6","+gametype","dm","+map","stormkeep"];
    const input = {gameSlug:game, identityProfile:game+"-unix-v1", customerOwned:true, communityServerId:id,
      home, startupPort:port, binary:game==="core-keeper"?binary:"/opt/playbound-host/games/"+game+"/"+binary,
      serverName:"Private", args, settings:{maxPlayers:6}};
    if (game === "counter-strike-2" || game === "team-fortress-2") {
      const room = {...input,managed:true};
      const pinned = privateSourceBinary(game, room);
      assert.match(pinned, /^\/usr\/local\/libexec\/playbound-isolated-/);
      assert.equal(privateSourceBinary(game,{...room,customerOwned:false}),null);
      assert.equal(privateSourceBinary(game,{...room,managed:false}),null);
      assert.equal(privateSourceBinary(game,{...room,identityProfile:null}),null);
      assert.equal(customerIsolationLaunch({...input,binary:pinned}).identityProfile, input.identityProfile);
    }
    const plan = customerIsolationLaunch(input);
    assert.equal(plan.identityProfile,input.identityProfile);
    if (openRaMod) assert.equal(JSON.parse(plan.identityRuntime.config).mod,openRaMod);
    else assert.equal(JSON.parse(plan.identityRuntime.config)[game === "space-station-14" ? "softMaxPlayers" : "maxPlayers"],6);
    assert.equal(plan.identityRuntime.port,port);
    if (game === "counter-strike-2") assert.deepEqual(plan.resourceLimits,{cpuMillis:2000,memoryMiB:3072});
    assert.throws(()=>customerIsolationLaunch({...input,binary:"/wrong"}));
    for (existing of [root,path.join("/var/lib/playbound-customer-runtime",id)]) {
      assert.throws(()=>customerIsolationLaunch(input),/migration/);
    }
  });
}

const originalHome=process.env.HOME;
process.env.HOME=home;
const {recipes,acceptedSettingsFor}=await import("./recipes.js");
if(originalHome===undefined) delete process.env.HOME;
else process.env.HOME=originalHome;

for(const [game,port,engine] of [
  ["sonic-robo-blast-2-kart",5029,"srb2kart"],
  ["hypersomnia",8412,"Hypersomnia-Headless.AppImage"],
  ["unvanquished",27965,"daemonded"],
  ["veloren",14006,"runtime/veloren-server-cli"],
  ["triplea",3303,"/opt/playbound-host/jre/temurin-25/bin/java"],
  ["red-eclipse",28801,"redeclipse_server_linux"],
  ["unturned",27075,"Unturned_Headless.x86_64"],
  ["dont-starve-together",11020,"bin64/dontstarve_dedicated_server_nullrenderer_x64"],
]){
  test(game+" uses the private launch contract from the actual recipe",t=>{
    t.mock.method(childProcess,"execFileSync",()=>{ throw Error("No migration journal"); });
    syncBuiltinESMExports();
    t.after(()=>{ t.mock.restoreAll();syncBuiltinESMExports(); });
    let existing="";
    t.mock.method(fs,"lstatSync",file=>{
      if(file===existing)return {};
      throw Object.assign(Error("missing"),{code:"ENOENT"});
    });
    t.mock.method(fs,"mkdirSync",()=>{throw Error("Premature legacy data creation")});
    const ctx={managed:true,customerOwned:true,name:"New room",partyId:id,identityProfile:game+"-unix-v1",settings:acceptedSettingsFor(game,{maxPlayers:6})};
    const binary=game==="sonic-robo-blast-2-kart"?path.join("/opt/playbound-host/games",game,engine):engine.startsWith("/")?engine:"/opt/playbound-host/games/"+game+"/"+engine;
    const args=recipes[game].args(port,ctx,binary);
    if (game==="triplea") args[5]=args[5].replaceAll("\\","/"); // The deployment uses POSIX JAR paths.
    recipes[game].spawnEnv?.(port,ctx);
    const input={...ctx,gameSlug:game,home,binary,args,communityServerId:id,startupPort:port,serverName:ctx.name};
    const plan=customerIsolationLaunch(input);
    assert.equal(plan.identityRuntime.port,port);
    assert.equal(plan.identityProfile,ctx.identityProfile);
    if (["red-eclipse","triplea"].includes(game)) {
      const pinned = privateSourceBinary(game,ctx);
      assert.ok(pinned);
      assert.equal(privateSourceBinary(game,{...ctx,customerOwned:false}),null);
      assert.equal(customerIsolationLaunch({...input,binary:pinned}).identityProfile,ctx.identityProfile);
    }
    if(game!=="triplea")assert.equal(JSON.parse(plan.identityRuntime.config).maxPlayers,6);
    if(game==="veloren")assert.throws(()=>customerIsolationLaunch({...input,startupPort:14005}));
    const folder=({"sonic-robo-blast-2-kart":"srb2kart-servers",hypersomnia:game,unvanquished:game})[game]||game+"-servers";
    existing=path.join(home,folder,"pb-"+id);
    assert.throws(()=>customerIsolationLaunch(input),/migration/i);
  });
}

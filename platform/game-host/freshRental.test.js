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
  ["factorio",34197,"bin/x64/factorio"],
  ["terraria",7870,"1458/Linux/TerrariaServer.bin.x86_64"],
  ["xonotic",26000,"xonotic-linux64-dedicated"],
];

for (const [game, port, binary] of cases) {
  test(game + " prepares only an untouched private room", t => {
    // No sudo, game processes, or access to production folders.
    t.mock.method(childProcess, "execFileSync", () => { throw Error("No migration journal"); });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    const root = path.join(home,game+"-servers","pb-"+id);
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
      : game === "team-fortress-2" ? ["-game","tf","-dedicated","-norestart","+ip","0.0.0.0","+map","ctf_2fort","+maxplayers","6","-port",String(port),"+hostname","Private","+rcon_password",password]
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
    assert.equal(JSON.parse(plan.identityRuntime.config)[game === "space-station-14" ? "softMaxPlayers" : "maxPlayers"],6);
    assert.equal(plan.identityRuntime.port,port);
    if (game === "counter-strike-2") assert.deepEqual(plan.resourceLimits,{cpuMillis:2000,memoryMiB:3072});
    assert.throws(()=>customerIsolationLaunch({...input,binary:"/wrong"}));
    for (existing of [root,path.join("/var/lib/playbound-customer-runtime",id)]) {
      assert.throws(()=>customerIsolationLaunch(input),/migration/);
    }
  });
}

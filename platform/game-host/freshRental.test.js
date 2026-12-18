import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { customerIsolationLaunch } from "./customerIsolation.js";

const home = "/var/lib/playbound-host";
const id = "c".repeat(24);
const password = "a".repeat(32);
const cases = [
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
    const args = game === "factorio" ? ["--config",path.join(root,"config.ini"),"--start-server",path.join(root,"saves","save.zip"),"--server-settings",path.join(root,"server-settings.json"),"--port",String(port),"--bind","0.0.0.0"]
      : game === "terraria" ? ["-port",String(port),"-maxplayers","6","-world",path.join(root,"Worlds","world.wld"),"-autocreate","2","-worldname","Private","-noupnp"]
      : ["+port",String(port),"+hostname","Private","+sv_public","1","+set","rcon_secure","0","+set","rcon_password",password,"+maxplayers","6","+gametype","dm","+map","stormkeep"];
    const input = {gameSlug:game, identityProfile:game+"-unix-v1", customerOwned:true, communityServerId:id,
      home, startupPort:port, binary:"/opt/playbound-host/games/"+game+"/"+binary,
      serverName:"Private", args, settings:{maxPlayers:6}};
    const plan = customerIsolationLaunch(input);
    assert.equal(plan.identityProfile,input.identityProfile);
    assert.equal(JSON.parse(plan.identityRuntime.config).maxPlayers,6);
    assert.equal(plan.identityRuntime.port,port);
    assert.throws(()=>customerIsolationLaunch({...input,binary:"/wrong"}));
    for (existing of [root,path.join("/var/lib/playbound-customer-runtime",id)]) {
      assert.throws(()=>customerIsolationLaunch(input),/migration/);
    }
  });
}

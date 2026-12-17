import test from "node:test";
import assert from "node:assert/strict";
import { customerIsolationLaunch } from "./customerIsolation.js";
import { slug, outcastRecipe } from "./jediOutcast.js";
import { generateRconPassword } from "./rcon.js";
import { randomBytes } from "node:crypto";
const recipe=outcastRecipe("/opt/playbound-host/games");
const id=randomBytes(12).toString("hex");
function plan(editionSlug){
  return {gameSlug:slug, editionSlug, communityServerId:id, customerOwned:true,
    binary:recipe.binaries[0].replaceAll("\\","/"),args:[],startupPort:28070,serverName:"Outcast test",
    rconPassword:generateRconPassword(),settings:{maxPlayers:10,map:"ctf_yavin"},
    identityProfile:slug+"-unix-v1",home:"/var/lib/playbound-host"};
}
test("Outcast customer handoff only uses the private helper",()=>{
  for(const edition of ["official","jk2mv"]){
    const ctx=plan(edition);
    assert.deepEqual(recipe.args(28070,ctx),[]);
    const launch=customerIsolationLaunch(ctx);
    assert.equal(launch.identityRuntime.port,28070);
    assert.equal(launch.identityRuntime.gameSlug,slug);
    const config=JSON.parse(launch.identityRuntime.config);
    assert.equal(config.maxPlayers,10);
    assert.equal(config.map,"ctf_yavin");
    assert.ok(config.rconPassword===ctx.rconPassword);
    assert.ok(!JSON.stringify(launch.args).includes(ctx.rconPassword));
    for(const invalid of [{editionSlug:"the-dark-alliance"},{mod:"other"},{startupPort:28090},{binary:"/tmp/other"}]){
      assert.throws(()=>customerIsolationLaunch({...ctx,...invalid}));
    }
    assert.throws(()=>recipe.args(28070,{...ctx,identityProfile:undefined}));
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spacemenTestToken, managedTestOptions, managedRecipes, managedConfig } from "./managedRooms.js";
import { CUSTOMER_IDENTITY_PORTS } from "./customerIdentityProfiles.js";

for (const [slug,recipe] of Object.entries(managedRecipes("/opt/playbound-host/games"))) {
  test(slug+" customer contract enforces identity, port stride and credentials",()=>{
    const players=slug==="valheim"?10:slug==="nazi-zombies-portable"?4:6;
    const ctx={managed:true,customerOwned:true,name:"New Room",identityProfile:slug+"-unix-v1",rconPassword:"a".repeat(24),settings:{maxPlayers:players}};
    if (["ddnet","openrct2","tf2-classified","alien-swarm-reactive-drop"].includes(slug)) {
      assert.throws(()=>recipe.args(recipe.portStart,ctx));
      ctx.editionSlug=slug;
      assert.throws(()=>recipe.args(recipe.portStart,{...ctx,editionSlug:"base"}));
    }
    const [first,last]=CUSTOMER_IDENTITY_PORTS[slug];
    for (let port=first;port<=last;port+=recipe.portStride) {
      const args=recipe.args(port,ctx);
      assert.deepEqual(args,[]);
      const config=managedConfig(slug,port,ctx,recipe.binaries[0],args);
      assert.equal(config.maxPlayers,players);
      if(slug==="valheim") assert.throws(()=>recipe.args(port,{...ctx,settings:{maxPlayers:8}}));
      assert.equal(config.rconPassword,recipe.rcon ? ctx.rconPassword : undefined);
    }
    for(const patch of [{customerOwned:false},{managed:false},{testSpawn:true},{identityProfile:null},{mod:"alien"},{settings:{map:"../x"}},{settings:{maxPlayers:99}}])
      assert.throws(()=>recipe.args(first,{...ctx,...patch}));
    if(recipe.rcon) assert.throws(()=>recipe.args(first,{...ctx,rconPassword:""}));
    if(recipe.portStride>1) assert.throws(()=>recipe.args(first+1,ctx));
    assert.throws(()=>recipe.args(last+1,ctx));
    assert.throws(()=>managedConfig(slug,first,ctx,"/other",[]));
    assert.throws(()=>managedConfig(slug,first,ctx,recipe.binaries[0],["-exec"]));
  });
}

test("private tests use disposable room identities with the expected edition",()=>{
  const id="a".repeat(24);
  assert.deepEqual(managedTestOptions("openra",id),{});
  assert.throws(()=>managedTestOptions("ddnet","pb-admin-test"));
  const recipe=managedRecipes("/opt/playbound-host/games").ddnet;
  const options=managedTestOptions("ddnet",id);
  assert.equal(options.editionSlug,"ddnet");
  assert.equal(options.partyId,null);
  const ctx={...options,partyId:options.communityServerId,managed:true,testSpawn:true};
  assert.deepEqual(recipe.args(recipe.portStart,ctx),[]);
  assert.throws(()=>recipe.args(recipe.portStart,{...ctx,customerOwned:false}));
  assert.throws(()=>recipe.args(recipe.portStart,{...ctx,identityProfile:null}));
  assert.equal(managedTestOptions("openrct2",id,()=>Buffer.from("example")).startingPark,"sv6.ZXhhbXBsZQ==");
});

test("Spacemen seals only an operator test token for a disposable identity", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "pb-credential-"));
  t.after(() => rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, "spacemen-test.env");
  const token = "f".repeat(32), id = "1".repeat(24);
  assert.equal(spacemenTestToken(dir), null);
  writeFileSync(file, "SPACEMEN_GSLT_1=invalid");
  assert.equal(spacemenTestToken(dir), null);
  writeFileSync(file, "SPACEMEN_GSLT_1=" + token + "\n");
  const opts = managedTestOptions("unfortunate-spacemen", id, null, spacemenTestToken(dir));
  assert.equal(Buffer.from(opts.sealedToken, "base64").length, 444);
  assert.ok(!JSON.stringify(opts).includes(token));
  assert.equal(managedTestOptions("alien-swarm-reactive-drop", id, null, token).sealedToken, undefined);
  assert.equal(managedTestOptions("unfortunate-spacemen", id, null, "bad").sealedToken, undefined);
});

test("only disposable password worlds get an encrypted test password", () => {
  const id = "c".repeat(24);
  const first = managedTestOptions("valheim", id);
  assert.equal(Buffer.from(first.sealedToken, "base64").length, 436);
  assert.notEqual(first.sealedToken, managedTestOptions("valheim", id).sealedToken);
  assert.ok(managedTestOptions("project-zomboid", id).sealedToken);
  for (const game of ["rust","unfortunate-spacemen","unturned","dont-starve-together"]) {
    assert.equal(managedTestOptions(game, id).sealedToken, undefined);
  }
  assert.deepEqual(managedTestOptions("aneurism-iv", id), {
    communityServerId:id, partyId:null, customerOwned:false,
  });
});

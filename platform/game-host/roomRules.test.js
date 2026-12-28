import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {roomRules,ruleProfiles,sourceCommands} from "./roomRules.js";
import {managedConfig,managedRecipes} from "./managedRooms.js";
import {minecraftRules} from "./minecraftRules.js";

for(const [game,fields] of Object.entries(ruleProfiles)){
  test(game+" rules are bounded to declared choices",()=>{
    const recipe=managedRecipes("/opt/playbound-host/games")[game];
    for(const field of fields){
      for(const value of field.pattern?["","AAAJABJAC"]:field.options.map(o=>o.value)){
        const settings={[field.key]:value};
        const expected=value==="inherit"||value===""?{}:settings;
        assert.deepEqual(roomRules(game,settings),expected);
        if(recipe){
          const ctx={identityProfile:game+"-unix-v1",managed:true,customerOwned:true,settings,rconPassword:"X".repeat(30)};
          const config=managedConfig(game,recipe.portStart,ctx,recipe.binaries[0],[]);
          assert.deepEqual(config.rules||{},expected);
        }
      }
      assert.throws(()=>roomRules(game,{[field.key]:"not-a-choice"}));
    }
  });
}
test("forced weapons are configured before enabling restrictions",()=>{
  assert.deepEqual(sourceCommands("fistful-of-frags",{loadout:"weapon_coltnavy"}),["fof_sv_force_weapons_list weapon_coltnavy","fof_sv_force_weapons 1"]);
  assert.deepEqual(sourceCommands("no-more-room-in-hell",{sv_difficulty:"nightmare"}),["sv_difficulty nightmare"]);
});
test("Minecraft access settings protect the existing list and reject malformed identities",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mc-rules-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const uuid="12345678-1234-1234-1234-123456789abc";
  const whitelist=path.join(dir,"whitelist.json");
  fs.writeFileSync(whitelist,"[]");
  assert.deepEqual(minecraftRules(dir,false,{}),[]);
  const rules=minecraftRules(dir,false,{allowedPlayers:"Steve:"+uuid,gamemode:"creative",pvp:false});
  assert.ok(rules.includes("white-list=true") && rules.includes("pvp=false") && rules.includes("gamemode=creative"));
  assert.deepEqual(JSON.parse(fs.readFileSync(whitelist)),[{name:"Steve",uuid}]);
  assert.equal(fs.readFileSync(whitelist+".before-playbound","utf8"),"[]");
  assert.ok(minecraftRules(dir,false,{}).includes("white-list=true"));
  assert.throws(()=>minecraftRules(dir,false,{allowedPlayers:"Steve"}));
  assert.throws(()=>minecraftRules(dir,true,{allowedPlayers:"Alex,alex"}));
  minecraftRules(dir,true,{allowedPlayers:"Long Name,Alex"});
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,"allowlist.json"))).length,2);
  assert.throws(()=>minecraftRules(dir,true,{difficulty:"bad"}));
});

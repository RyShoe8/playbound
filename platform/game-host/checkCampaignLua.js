// Test the shipped Lua callbacks against an engine fixture. Use either a
// locally available Lua interpreter or a test-only Fengari installation.
import assert from "node:assert/strict";
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {etScriptHeader,etFinal} from "./campaignRooms.js";
const load=file=>fs.readFileSync(new URL(file,import.meta.url),"utf8");
const code=load("./campaign-et.lua"), fixture=load("./tests/campaign-et.lua");
function execute(chunk){
  if(process.argv.includes("--fengari")){
    const {lua,lauxlib,lualib,to_luastring,to_jsstring}=createRequire(import.meta.url)("fengari");
    const L=lauxlib.luaL_newstate();
    try{
      lualib.luaL_openlibs(L);
      const status=lauxlib.luaL_dostring(L,to_luastring(chunk));
      const text=to_jsstring(lua.lua_tostring(L,-1));
      assert.equal(status,lua.LUA_OK,text);
      return text;
    }finally{lua.lua_close(L);}
  }
  const input="local function exercise()\n"+chunk+"\nend\nio.write(exercise())";
  return execFileSync("lua",["-"],{input,encoding:"utf8"});
}
for(const map of ["oasis","battery","goldrush","radar","fueldump"]){
  for(let humans=2;humans<=6;humans++){
    const seats=Array.from({length:6},(_,i)=>i<humans?String(i).repeat(32):null);
    const spec={gameSlug:"wolfenstein-enemy-territory",build:"2.86.2",seats,map,attempt:"f".repeat(32)};
    const output=execute(etScriptHeader(spec)+"local testMap="+JSON.stringify(map)+"\n"+code+"\n"+fixture);
    const report=etFinal(output,spec.build);
    assert.equal(report.map,map);
    assert.equal(report.seconds,60);
    assert.equal(report.players.filter(p=>p.bot).length,6-humans);
    assert.equal(report.players.filter(p=>p.side==="axis").length,3);
    assert.ok(report.players.every(p=>p.xp===17&&p.kills===3&&p.deaths===1&&p.assists===2));
  }
}
console.log("ET Lua callbacks passed 25 simulated matches across five maps, two to six humans.");

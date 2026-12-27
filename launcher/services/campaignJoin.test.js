const {test}=require("node:test");
const assert=require("node:assert/strict");
const {campaignJoin}=require("./campaignJoin");
const endpoint={host:"127.0.0.1",port:27960};
const et={...endpoint,gameSlug:"wolfenstein-enemy-territory",editionSlug:"et-legacy",ticket:"e".repeat(32)};
const ra={...endpoint,gameSlug:"openra",editionSlug:"official",mod:"ra"};
const exe=entry=>entry.exe;
test("co-op campaigns use only the official install and never forward seat codes",()=>{
  for(const gameSlug of ["mindustry","factorio"]){
    const input={...endpoint,gameSlug,editionSlug:"official",ticket:"private"};
    assert.deepEqual(campaignJoin(input,{official:{exe:"game"}},exe),{join:endpoint,gameSlug,edition:"official",options:{}});
    assert.throws(()=>campaignJoin({...input,editionSlug:"wrong"},{official:{exe:"game"}},exe));
  }
});
test("mission recognizes both installs of the ET Legacy client",()=>{
  const editions={official:{exe:"D:\\Games\\ETL.exe"}};
  assert.equal(campaignJoin(et,editions,exe).edition,"official");
  const result=campaignJoin(et,{...editions,"et-legacy":{exe:"/usr/bin/etl"}},exe);
  assert.equal(result.edition,"et-legacy");
  assert.deepEqual(result.options,{missionSeat:et.ticket});
  assert.deepEqual(result.join,endpoint);
  assert.throws(()=>campaignJoin(et,{official:{exe:"ET.exe"}},exe));
  assert.throws(()=>campaignJoin({...et,ticket:"wrong"},editions,exe));
});
test("Red Alert honors the installed edition without accepting unrelated titles or arguments",()=>{
  const editions={"red-alert":{exe:"OpenRA.exe"},"ra2":{exe:"other.exe"}};
  assert.equal(campaignJoin(ra,editions,exe).edition,"red-alert");
  assert.throws(()=>campaignJoin({...ra,mod:"ra2"},editions,exe));
  assert.throws(()=>campaignJoin({...ra,host:"bad host"},editions,exe));
  assert.throws(()=>campaignJoin(ra,{ra2:editions.ra2},exe));
});
test("community campaigns join with what their own game needs",()=>{
  const wes={...endpoint,gameSlug:"battle-for-wesnoth",editionSlug:"official",campaign:"wesnoth-scifi",name:"Ada-1",addons:["scifi"]};
  assert.deepEqual(campaignJoin(wes,{official:{exe:"wesnoth"}},exe),{gameSlug:"battle-for-wesnoth",join:{...endpoint,name:"Ada-1"},edition:"official",options:{},addons:["scifi"]});
  for(const bad of [{name:"--help me"},{addons:["../evil"]},{addons:"scifi"},{campaign:undefined}])
    assert.throws(()=>campaignJoin({...wes,...bad},{official:{exe:"wesnoth"}},exe));
  const doom={...endpoint,gameSlug:"freedoom",editionSlug:"official",campaign:"freedoom-phase-2",password:"0123456789ab"};
  assert.deepEqual(campaignJoin(doom,{zandronum:{exe:"zandronum"}},exe).join,{...endpoint,password:doom.password,iwad:"freedoom2.wad"});
  assert.throws(()=>campaignJoin(doom,{official:{exe:"other"}},exe),/Zandronum/);
  assert.throws(()=>campaignJoin({...doom,password:"+quit"},{zandronum:{exe:"zandronum"}},exe));
});
test("Wesnoth connects with the option it accepts and signs in by name",()=>{
  const {getPlayerNameLaunchArgs,wesnothName}=require("./gamePlayerName");
  assert.equal(wesnothName("Zoë the 2nd!"),"Zoe-the-2nd");
  assert.deepEqual(getPlayerNameLaunchArgs("battle-for-wesnoth","Zoë",["--server","a:1"]),["--username","Zoe"]);
  assert.deepEqual(getPlayerNameLaunchArgs("battle-for-wesnoth","Zoë",[]),[]);
});

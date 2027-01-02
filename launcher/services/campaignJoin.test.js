const {test}=require("node:test");
const assert=require("node:assert/strict");
const {campaignJoin,seatArgs}=require("./campaignJoin");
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
test("a duel uses the official install and presents the seat each server can read",()=>{
  const ticket="d".repeat(32);
  for(const gameSlug of ["openarena","xonotic","unvanquished","warzone-2100","luanti","supertuxkart","0ad","red-eclipse","teeworlds","openttd","hypersomnia","freeciv","hedgewars"]){
    const input={...endpoint,gameSlug,editionSlug:"official",ticket};
    const plan=campaignJoin(input,{official:{exe:"game.exe"}},exe);
    assert.deepEqual(plan,{gameSlug,join:endpoint,edition:"official",options:{missionSeat:ticket}});
    assert.throws(()=>campaignJoin(input,{mod:{exe:"game.exe"}},exe),/Install/);
    assert.throws(()=>campaignJoin({...input,ticket:'x" +quit'},{official:{exe:"game.exe"}},exe));
  }
  assert.deepEqual(seatArgs("openarena",ticket),["+setu","pbseat",ticket]);
  assert.deepEqual(seatArgs("unvanquished",ticket),["+setu","pbseat",ticket]);
  assert.deepEqual(seatArgs("wolfenstein-enemy-territory",ticket),["+setu","pbseat",ticket]);
  assert.deepEqual(seatArgs("xonotic",ticket),["+alias","cl_hook_gamestart_all","say_team PB-"+ticket]);
  assert.deepEqual(seatArgs("xonotic","x; quit"),[]);
  // game-host/campaignDuels.test.js expects this same name from luantiSeat.
  assert.deepEqual(seatArgs("luanti",ticket),["--name","pb-c2dfc4cf30257f99","--password",ticket]);
  assert.deepEqual(seatArgs("luanti","x --go"),[]);
  // The same file expects this name from zeroAdSeat.
  assert.deepEqual(seatArgs("0ad",ticket),["-autostart-playername=pb-d4024fc5b211b787"]);
  assert.deepEqual(seatArgs("0ad","x --go"),[]);
  // kartSeat.js and teeSeat.js write these seats into a settings folder instead.
  for(const slug of ["supertuxkart","teeworlds","openttd","hypersomnia","hedgewars"])assert.deepEqual(seatArgs(slug,ticket),[]);
  assert.deepEqual(seatArgs("red-eclipse",ticket),["-x"+require("./eclipseSeat").seatScript(ticket)]);
  assert.deepEqual(seatArgs("red-eclipse",'x"; quit'),[]);
  assert.deepEqual(seatArgs("openarena"),[]);
});
test("OpenHV joins with the base game and no ticket",()=>{
  const hv={...endpoint,gameSlug:"openhv",editionSlug:"official",mod:"hv"};
  assert.deepEqual(campaignJoin(hv,{official:{exe:"OpenHV.exe"}},exe),{gameSlug:"openhv",join:endpoint,edition:"official",options:{}});
  assert.throws(()=>campaignJoin(hv,{},exe),/Install OpenHV/);
  assert.throws(()=>campaignJoin({...hv,mod:"ra"},{official:{exe:"OpenHV.exe"}},exe));
});
test("Red Alert honors the installed edition without accepting unrelated titles or arguments",()=>{
  const editions={"red-alert":{exe:"OpenRA.exe"},"ra2":{exe:"other.exe"}};
  assert.equal(campaignJoin(ra,editions,exe).edition,"red-alert");
  assert.throws(()=>campaignJoin({...ra,mod:"ra2"},editions,exe));
  assert.throws(()=>campaignJoin({...ra,host:"bad host"},editions,exe));
  assert.throws(()=>campaignJoin(ra,{ra2:editions.ra2},exe));
});

test("campaign seats select the right edition, reject mixed routes and keep the ticket private",async t=>{
  const fs=require("node:fs"), path=require("node:path");
  const {campaignArgs}=require("./campaignAssets");
  const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"pb-seat-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ticket="a".repeat(12);
  for(const [route,gameSlug,editionSlug] of [["coop-first-freedoom","freedoom","zandronum"],
    ["coop-second-freedoom","freedoom","zandronum"],["coop-erekir","mindustry","official"],
    ["coop-wings-of-victory","battle-for-wesnoth","official"]]){
    const input={...endpoint,gameSlug,editionSlug,route,stage:1,ticket};
    const installs={[editionSlug]:{exe:"test.exe"}};
    assert.throws(()=>campaignJoin({...input,stage:3},installs,exe));
    assert.throws(()=>campaignJoin({...input,ticket:"wrong"},installs,exe));
    assert.throws(()=>campaignJoin({...input,route:"coop-unknown"},installs,exe));
    const plan=campaignJoin(input,installs,exe);
    assert.deepEqual(plan.join,endpoint);
    if(gameSlug==="freedoom"){
      assert.throws(()=>campaignJoin(input,{official:{exe:"doom.exe"}},exe));
      const args=await campaignArgs(gameSlug,editionSlug,endpoint,plan.options.campaignSeat,"zandronum.exe",dir);
      assert.equal(args[1],route==="coop-first-freedoom"?"freedoom1.wad":"freedoom2.wad");
      assert.equal(fs.readFileSync(args[3],"ascii").slice(0,2),"PK");
      assert.equal(args[5],"PB"+ticket);
    }
  }
});

test("every crew mission hands off the assigned room and matching tracker",async t=>{
  const fs=require("node:fs"),path=require("node:path");
  const {campaignArgs}=require("./campaignAssets");
  const {crewSetup}=await import("../../platform/public/library-owned/campaignSamples.mjs");
  const {coopStories}=await import("../../platform/public/library-owned/coopStories.mjs");
  const {applyConnectTemplates,clientConnectArgs}=require("./connectArgs");
  const routes=require("../../platform/game-host/campaignRoutes.json");
  const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"pb-crew-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const ticket="1234abcdef12",address=endpoint.host+":"+endpoint.port;
  const tracker=path.join(tmp,"data","add-ons","PlayBoundCrewV1","_main.cfg");
  const wesnoth=async(file,[flag])=>{
    assert.equal(file,"wesnoth.exe");
    assert.ok(["--simple-version","--userdata-path"].includes(flag));
    return {stdout:(flag==="--simple-version"?"1.18.7":tmp)+"\r\n"};
  };
  assert.equal(crewSetup("series-mindustry"),undefined);
  for(const story of coopStories){
    const route=story.key,gameSlug=story.slug;
    const editionSlug=gameSlug==="freedoom"?"zandronum":"official";
    const file=gameSlug==="freedoom"?"zandronum.exe":gameSlug==="mindustry"?"Mindustry.jar":gameSlug==="hurry-curry"?"hurrycurry.exe":"wesnoth.exe";
    const installs={[editionSlug]:{exe:file}};
    for(const stage of routes[route].maps.keys()){
      const info=crewSetup(route,stage);
      const plan=campaignJoin({...endpoint,gameSlug,editionSlug,route,stage,ticket},installs,exe);
      assert.deepEqual(plan.join,endpoint);
      if(gameSlug==="mindustry"){
        assert.match(info.text,/\/pb/);
        assert.deepEqual(plan.options,{});
        assert.deepEqual(applyConnectTemplates(clientConnectArgs(gameSlug,editionSlug),plan.join,editionSlug),[address]);
        continue;
      }
      const args=await campaignArgs(gameSlug,plan.edition,plan.join,plan.options.campaignSeat,file,tmp,wesnoth);
      if(gameSlug==="freedoom"){
        assert.deepEqual(args,["-iwad",story.requires[1],"-file",path.join(tmp,"campaigns","v1","pbcrew.pk3"),"+name","PB"+ticket,"+connect",address]);
        assert.ok(info.text.includes(story.requires[1]));
      }else if(gameSlug==="hurry-curry"){
        assert.deepEqual(args,["--","ws://"+address+"/"+ticket]);
        assert.match(info.text,/straight into the kitchen/);
      }else{
        assert.deepEqual(args,["--username","PB"+ticket,"--server",address]);
        assert.match(info.text,/PlayBound tracking/);
        for(const addon of story.requires.slice(1))assert.ok(info.text.includes(addon));
        if(stage)assert.ok(info.text.includes("load the save for "+story.chapters[stage].name));
        assert.equal(info.download,undefined);
        assert.ok(info.text.includes("Wesnoth 1.18.x"));
        assert.equal(story.requires[0],"The Battle for Wesnoth 1.18.x");
        assert.match(fs.readFileSync(tracker,"utf8"),/id=PlayBoundCrewV1/);
      }
    }
  }
  const seat={route:"coop-world-conquest",stage:0,ticket};
  const launch=run=>campaignArgs("battle-for-wesnoth","official",endpoint,seat,"wesnoth.exe",tmp,run);
  for(const version of ["1.18.0","1.18.5","1.18.12"]){
    await launch(async(file,args)=>args[0]==="--simple-version"?{stdout:version}:wesnoth(file,args));
  }
  for(const version of ["1.16.7","1.19.0","1.180.1","1.18.","1.18.7-dev",""]){
    await assert.rejects(launch(async()=>({stdout:version})),/requires Wesnoth 1.18.x/);
  }
  fs.writeFileSync(tracker,"existing player file");
  await assert.rejects(launch(wesnoth),/existing campaign file differs/);
  assert.equal(fs.readFileSync(tracker,"utf8"),"existing player file");
});
test("a Wesnoth campaign brings every add-on its preview lists",async()=>{
  const {coopStories}=await import("../../platform/public/library-owned/coopStories.mjs");
  const routes=require("../../platform/game-host/campaignRoutes.json");
  for(const story of coopStories.filter(s=>s.slug==="battle-for-wesnoth"))
    assert.deepEqual(routes[story.key].addons??[],story.requires.slice(1),story.key);
});
test("Wesnoth connects with the option it accepts and signs in by name",()=>{
  const {getPlayerNameLaunchArgs}=require("./gamePlayerName");
  assert.deepEqual(getPlayerNameLaunchArgs("battle-for-wesnoth","Zoë the 2nd!",["--server","a:1"]),["--username","Zoe-the-2nd"]);
  assert.deepEqual(getPlayerNameLaunchArgs("battle-for-wesnoth","Zoë",["--username","PB1","--server","a:1"]),[]);
  assert.deepEqual(getPlayerNameLaunchArgs("battle-for-wesnoth","Zoë",[]),[]);
});

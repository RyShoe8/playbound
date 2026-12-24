// Run as an unprivileged user in a fresh network namespace with loopback only,
// private /sys and a disposable HOME. No platform API, public rooms or shared saves.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {networkInterfaces} from "node:os";
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {setTimeout as wait} from "node:timers/promises";
import {resolveRecipe} from "./recipes.js";
import {prepareMission,campaignResult,forgetMission} from "./campaignRooms.js";
import {mindustryInput,coopFolder} from "./campaignCoop.js";

assert.equal(process.platform,"linux");
assert.notEqual(process.getuid(),0);
assert.deepEqual(fs.readdirSync("/sys/class/net"),["lo"]);
assert.ok(Object.values(networkInterfaces()).flat().every(v=>v.internal));
const root=process.env.HOME;
assert.equal(path.resolve(root),fs.realpathSync(root));
assert.match(root,/\/pb-mission-check-[\w-]+\/runtime$/);
const plans=JSON.parse(fs.readFileSync(new URL("./campaignCoop.json",import.meta.url),"utf8"));

// Exercise the real /pb handler and spawn each wave. The test seats have no
// network clients. Remove enemies programmatically once the engine counts them.
function waveFixture(target,seats){
  const setup=[
    'function seat(n){var p=Player.create();p.name="PB"+n;p.con=new JavaAdapter(Packages.mindustry.net.NetConnection,{send:function(){},close:function(){}},"127.0.0.1");p.con.uuid="pb"+n;p.con.player=p;p.team(Team.sharded);p.add();return p;}',
    ...(seats===1?[
      'var a=seat(1)',
      'print("PB partial "+Vars.state.rules.waveTimer)',
      'Vars.netServer.clientCommands.handleMessage("/pb aaaaaaaaaaaa",a)',
    ]:[
      'var a=seat(1),b=seat(2)',
      'Vars.netServer.clientCommands.handleMessage("/pb aaaaaaaaaaaa",a)',
      'Vars.netServer.clientCommands.handleMessage("/pb aaaaaaaaaaaa",b)',
      'print("PB partial "+Vars.state.rules.waveTimer)',
      'Vars.netServer.clientCommands.handleMessage("/pb bbbbbbbbbbbb",b)',
    ]),
    'print("PB full "+Vars.state.rules.waveTimer)',
    `var check=0,seen=0;
    Events.run(Trigger.update,run(function(){
      if(!Vars.state.isGame()||Vars.spawner.isSpawning())return;
      if(Vars.state.enemies>0){
        if(check===0){
          if(seen!==Vars.state.wave-1){seen=Vars.state.wave-1;print("PB wave "+seen);}
          check=10;
        }
        if(--check===0){
          if(Core.files.local("pb-final.json").exists())print("PB early");
          Groups.unit.each(cons(function(u){if(u.team==Team.crux)u.kill();}));
        }
      }else if(Vars.state.wave<=${target}&&seen===Vars.state.wave-1)Vars.logic.runWave();
    }))`.replace(/\s+/g," ")
  ];
  return setup.map(line=>"js "+line+"\n").join("");
}

// Only the private copy gets a test roster. Use actual recipe ingredients,
// machine output and production statistics. Never inject a score.
function factoryFixture(dir,target){
  const settings=path.join(dir,"server-settings.json");
  const opts=JSON.parse(fs.readFileSync(settings,"utf8"));
  assert.equal(opts.require_user_verification,true);
  assert.deepEqual(opts.visibility,{public:false,lan:false});
  fs.writeFileSync(settings,JSON.stringify({...opts,auto_pause:false,require_user_verification:false}));
  const lua=path.join(dir,"scenarios/playbound/control.lua");
  const body=fs.readFileSync(lua,"utf8")
    .replace("#game.connected_players~=#players","game.tick<120")
    .replace("game.get_player(name)",'{connected=true,force=game.forces.player,controller_type=defines.controllers.character}');
  fs.writeFileSync(lua,body+`
script.on_nth_tick(1,function()
  if game.tick==0 then game.speed=5 end
  if game.tick==150 then
    assert(storage.pb_base==0 and not storage.pb_done)
    assert(defines.controllers.spectator and defines.controllers.character)
    local world=game.surfaces[1]
    local steel=objective=="steel-plate"
    game.forces.player.recipes[objective].enabled=true
    storage.machines={}
    for i=1,${target} do
      local pos={x=(i%16)*4-32,y=math.floor(i/16)*4-20}
      local entity=world.create_entity{name=steel and "steel-furnace" or "assembling-machine-2",position=pos,force="player"}
      if steel then
        entity.insert{name="coal",count=2}
        entity.insert{name="iron-plate",count=5}
      else
        world.create_entity{name="medium-electric-pole",position={pos.x+2,pos.y},force="player"}
        entity.set_recipe(objective)
        if objective=="electronic-circuit" then
          entity.insert{name="copper-cable",count=3}
          entity.insert{name="iron-plate",count=1}
        else
          entity.insert{name="iron-gear-wheel",count=1}
          entity.insert{name="copper-plate",count=1}
        end
        table.insert(storage.machines,entity)
      end
    end
  end
  for _,entity in ipairs(storage.machines or {}) do entity.energy=1000000 end
end)
`);
}

const results={};
for(const [gameSlug,stages] of Object.entries(plans)){
  if(process.argv.length>2&&!process.argv.slice(2).includes(gameSlug))continue;
  const mine=gameSlug==="mindustry";
  results[gameSlug]=[];
  // Mindustry can also be played by one person. Check the first mission that way too.
  const runs=[...stages.map(stage=>({...stage,seats:2})),...(mine?[{...stages[0],seats:1}]:[])];
  for(const {map,target,seats} of runs){
    const spec={gameSlug,map,attempt:randomBytes(16).toString("hex"),build:mine?"160.9":"2.1.28",
      seats:(mine?["aaaaaaaaaaaa","bbbbbbbbbbbb"]:["Alice","Bob"]).slice(0,seats)};
    const dir=coopFolder(spec);
    assert.ok(dir.startsWith(root+"/")&&!fs.existsSync(dir));
    const ctx={partyId:"campaign-"+spec.attempt,name:"PlayBound isolated check",editionSlug:"official"};
    const {recipe,binary}=resolveRecipe(gameSlug,ctx);
    const port=recipe.portStart;
    await recipe.prepareSpawn?.(port,ctx);
    const args=prepareMission(spec,recipe.args(port,ctx,binary));
    assert.equal(campaignResult(spec),null);
    if(!mine)factoryFixture(dir,target);
    const child=spawn(binary,args,{cwd:recipe.cwd(port,ctx),env:{...process.env,...recipe.spawnEnv?.(port,ctx)}});
    let log="";
    for(const stream of [child.stdout,child.stderr])stream.on("data",b=>{log+=b;});
    const exited=new Promise(resolve=>child.once("exit",resolve));
    const until=async test=>{
      const end=Date.now()+90000;
      while(!test()){
        assert.ok(child.exitCode===null&&child.signalCode===null&&Date.now()<end,log.slice(-2400));
        await wait(100);
      }
    };
    try {
      if(mine){
        child.stdin.write(mindustryInput(spec,port));
        await until(()=>log.includes("Opened a server on port")&&fs.existsSync(path.join(dir,"pb-ready")));
        child.stdin.write(waveFixture(target,seats));
      }
      await until(()=>campaignResult(spec));
      if(mine){
        assert.match(log,/PB partial false/);
        assert.match(log,/PB full true/);
        assert.doesNotMatch(log,/PB early/);
        assert.deepEqual([...log.matchAll(/PB wave (\d+)/g)].map(m=>Number(m[1])),Array.from({length:target},(_,i)=>i+1));
      }
      const {map:actual,value,build,seconds}=campaignResult(spec);
      assert.equal(actual,map);
      assert.equal(value,target);
      if(seats===2)results[gameSlug].push({map,value,build,seconds});
      console.log(gameSlug,build,map,value,seats===1?"solo passed":"passed");
    }finally{
      if(child.exitCode===null){
        if(mine)child.stdin.end("exit\n");
        else child.kill("SIGINT");
        await Promise.race([exited,wait(5000,null,{ref:false})]);
        if(child.exitCode===null)child.kill("SIGKILL");
      }
      await exited;
      forgetMission(spec);
      assert.ok(!fs.existsSync(dir));
    }
  }
}
assert.ok(Object.keys(results).length);
fs.writeFileSync(path.join(root,"coop-results.json"),JSON.stringify(results,null,2)+"\n");

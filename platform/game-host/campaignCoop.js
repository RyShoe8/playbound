import fs from "node:fs";
import path from "node:path";
import {verifyMindustryInstallation} from "./mindustryUpdates.js";
import {verifyFactorioInstallation} from "./factorioUpdates.js";

import {libraryStage,sectorLoader} from "./campaignLibrary.js";

const plans=JSON.parse(fs.readFileSync(new URL("./campaignCoop.json",import.meta.url),"utf8"));
const home=process.env.HOME||"/var/lib/playbound-host";
export const coopGame=slug=>slug==="factorio"||slug==="mindustry";
export function coopStage({gameSlug,build,map,seats,attempt}){
  const stage=coopGame(gameSlug)&&plans[gameSlug].find(s=>s.map===map);
  const user=gameSlug==="factorio"?/^[a-zA-Z0-9_-]{1,32}$/:/^[0-9a-f]{12}$/;
  if(!stage||!/^\d+\.\d+(\.\d+)?$/.test(build)||typeof build!=="string"||!/^([a-f0-9]{32})$/.test(attempt)||
      !Array.isArray(seats)||seats.length<1||seats.length>6||!seats.every(s=>typeof s==="string"&&user.test(s))||
      new Set(seats.map(s=>s.toLowerCase())).size!==seats.length)throw Error("Invalid co-op mission");
  return stage;
}
export function coopFolder(spec){
  coopStage(spec);
  return spec.gameSlug==="factorio"?path.join(home,"factorio-servers-rooms","pb-"+spec.attempt.slice(-24)):
    path.join(home,"mindustry","pb-campaign-"+spec.attempt);
}
function privateFile(file,body){
  if(!fs.existsSync(file))fs.writeFileSync(file,body,{mode:0o600,flag:"wx"});
  else if(fs.realpathSync(file)!==file||fs.readFileSync(file,"utf8")!==body)throw Error("Mission changed");
}
export function prepareCoop(spec,args,games){
  const stage=coopStage(spec),dir=coopFolder(spec);
  const factory=spec.gameSlug==="factorio";
  const verify=factory?verifyFactorioInstallation:verifyMindustryInstallation;
  if(verify(path.join(games,spec.gameSlug)).buildId!==spec.build)throw Error("Co-op server version changed");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.realpathSync(dir)!==dir)throw Error("Invalid mission path");
  privateFile(path.join(dir,"pb-room.json"),JSON.stringify([spec.attempt,spec.map,spec.build,spec.seats]));
  if(!factory)return args;
  const scenario=path.join(dir,"scenarios","playbound");
  fs.mkdirSync(scenario,{recursive:true,mode:0o700});
  if(fs.realpathSync(scenario)!==scenario||args[args.indexOf("--config")+1]!==path.join(dir,"config.ini"))throw Error("Unexpected scenario path");
  const whitelist=path.join(dir,"server-whitelist.json");
  privateFile(whitelist,JSON.stringify(spec.seats));
  privateFile(path.join(scenario,"control.lua"),factorioControl(spec,stage));
  const index=args.indexOf("--start-server");
  if(index<0)throw Error("Unexpected factory recipe");
  return [...args.slice(0,index),"--start-server-load-scenario","playbound",...args.slice(index+2),"--use-server-whitelist","--server-whitelist",whitelist];
}
export function factorioControl(spec,stage=coopStage(spec)){
  return `require("__base__/script/freeplay/control.lua")
local players={${spec.seats.map(s=>JSON.stringify(s)).join(",")}}
local objective="${stage.objective}"
script.on_nth_tick(120,function()
  if storage.pb_done then return end
  if #game.connected_players~=#players then return end
  for _,name in ipairs(players) do
    local p=game.get_player(name)
    if not p or not p.connected or p.force.name~="player" or p.controller_type==defines.controllers.spectator then return end
  end
  local n=game.forces.player.get_item_production_statistics(game.surfaces[1]).get_input_count(objective)
  if not storage.pb_base then storage.pb_base=n end
  if n-storage.pb_base>=${stage.target} then
    helpers.write_file("pb-final.json",helpers.table_to_json({attempt="${spec.attempt}",map="${stage.map}",value=n-storage.pb_base,seats=players,seconds=math.ceil(game.tick/60)}),false,0)
    storage.pb_done=true
    game.print("Shipment complete. Return to PlayBound for the next mission.")
  end
end)
`;
}

// The server handles /pb privately. Never post a seat code to global chat.
export function mindustryInput(spec,port){
  // A campaign sector is won by outlasting its waves or by destroying every enemy core.
  const sector=spec.campaign?libraryStage(spec):null;
  const stage=sector?{map:sector.map,target:sector.waves??1}:coopStage(spec);
  const cores=!!sector?.cores;
  if(spec.gameSlug!=="mindustry"||!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid Mindustry startup");
  const script=`(function(){
    var codes=${JSON.stringify(spec.seats)},bound=[],done=false,armed=false,finalSeen=false,started=Date.now();
    function finish(n){
      if(done)return;
      Core.files.local("pb-final.json").writeString(JSON.stringify({attempt:"${spec.attempt}",map:"${stage.map}",seats:codes,value:n,seconds:Math.max(1,Math.ceil((Date.now()-started)/1000))}));
      done=true;
      Call.sendMessage("Mission complete. Return to PlayBound.");
    }
    function full(){
      var ids=[];
      Groups.player.each(cons(function(p){if(p.team()==Team.sharded)ids.push(String(p.uuid()));}));
      return ids.length===codes.length && codes.every(function(_,i){return ids.indexOf(bound[i])>=0;});
    }
    Vars.netServer.clientCommands.register("pb","<code>","Join your campaign seat",new Packages.arc.util.CommandHandler.CommandRunner({accept:function(args,p){
      var i=codes.indexOf(String(args[0])),uuid=String(p.uuid());
      if(i<0||p.team()!=Team.sharded||bound[i]&&bound[i]!==uuid||bound.indexOf(uuid)>=0&&bound.indexOf(uuid)!==i){p.sendMessage("Check your PlayBound seat code.");return;}
      bound[i]=uuid;p.sendMessage("Campaign seat connected.");
      if(full()&&!armed){armed=true;started=Date.now();Vars.state.rules.waveTimer=${!cores};}
    }}));
    Events.run(Trigger.update,run(function(){
      if(done||!armed||!Vars.state.isGame()||${cores})return;
      var ready=full();
      Vars.state.rules.waveTimer=ready&&Vars.state.wave<=${stage.target};
      if(Vars.state.wave>${stage.target}&&Vars.state.enemies>0)finalSeen=true;
      if(!ready||!finalSeen||Vars.spawner.isSpawning()||Vars.state.enemies!==0||
        ${sector?"false":`String(Vars.state.map.file.nameWithoutExtension()).toLowerCase()!=="${stage.map.toLowerCase()}"`})return;
      if(Team.sharded.core()!=null)finish(${stage.target});
    }));
    Events.on(GameOverEvent,cons(function(e){if(!armed||!full())return;if(e.winner!=Team.sharded)finish(0);else if(${cores})finish(1);}));
    Core.files.local("pb-ready").writeString("ok");
  })()`.replace(/\s+/g," ");
  return ["config port "+port,"config name PlayBound campaign","config enableVotekick false","config autoPause true",
    "playerlimit "+spec.seats.length,"js "+script,...(sector?[sectorLoader(stage.map)]:["host "+stage.map+" survival"]),"js Vars.state.rules.waveSending=false; Vars.state.rules.waveTimer=false",""].join("\n");
}
export function coopResult(spec,plainFile){
  const stage=coopStage(spec);
  const file=path.join(coopFolder(spec),spec.gameSlug==="factorio"?"script-output":"", "pb-final.json");
  if(!plainFile(file,4096))return null;
  const body=fs.readFileSync(file,"utf8");
  if(!body.trimEnd().endsWith("}"))return null;
  const result=JSON.parse(body);
  if(result.map!==spec.map||result.attempt!==spec.attempt||JSON.stringify(result.seats)!==JSON.stringify(spec.seats)||
    !Number.isSafeInteger(result.seconds)||result.seconds<1||!Number.isSafeInteger(result.value)||result.value<0||
    (spec.gameSlug==="factorio"?result.value<stage.target:result.value!==0&&result.value!==stage.target))throw Error("Invalid mission result");
  return {...result,build:spec.build};
}
export function removeCoop(spec){
  const dir=coopFolder(spec);
  if(!fs.existsSync(dir))return;
  const marker=path.join(dir,"pb-room.json");
  if(fs.realpathSync(dir)!==dir||fs.realpathSync(marker)!==marker||fs.readFileSync(marker,"utf8")!==JSON.stringify([spec.attempt,spec.map,spec.build,spec.seats]))
    throw Error("Invalid cleanup target");
  fs.rmSync(dir,{recursive:true});
}

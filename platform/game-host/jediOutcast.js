import {roomRules} from "./roomRules.js";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

export const slug="star-wars-jedi-knight-ii";
const modes={ffa:0,duel:3,ctf:7};
const maps=new Set([
  "ffa_bespin","ffa_deathstar","ffa_imperial","ffa_ns_hideout","ffa_ns_streets","ffa_raven","ffa_yavin",
  "duel_bay","duel_carbon","duel_jedi","duel_pit","duel_bespin","duel_hangar","duel_temple","duel_training",
  "ctf_bespin","ctf_imperial","ctf_ns_streets","ctf_yavin",
]);
function check(ctx) {
  if(ctx.customerOwned && ctx.identityProfile!==slug+"-unix-v1") throw Error("Customer hosting requires a verified JK2 identity profile");
  if(ctx.editionSlug && !["base","official","jk2mv"].includes(ctx.editionSlug))throw Error("This is a single-player campaign");
}
export function outcastRecipe(root) {
  const base=path.join(root,slug);
  const homes=new Map();
  function cleanup(port, recoveredDir){
    if (!homes.has(port) && recoveredDir && path.dirname(recoveredDir)===os.tmpdir() &&
        /^pb-jk2-room-[a-zA-Z0-9]{6}$/.test(path.basename(recoveredDir))) {
      const info=fs.lstatSync(recoveredDir,{throwIfNoEntry:false});
      if (info?.isDirectory() && info.uid===process.getuid() && !(info.mode&0o077)) homes.set(port,recoveredDir);
    }
    const home=homes.get(port);
    if(home)fs.rmSync(home,{recursive:true,force:true});
    homes.delete(port);
  }
  return {
    binaries:[path.join(base,"linux-amd64","jk2mvded")],
    portStart:28070,portEnd:28089,protocol:"udp",rcon:"quake3",
    prepareSpawn(port,ctx){
      check(ctx);
      if(ctx.customerOwned)return; // The isolated helper creates the private configuration.
      for(const n of [0,1,2,5,"mv","mv2"])if(!fs.statSync(path.join(base,"base","assets"+n+".pk3"),{throwIfNoEntry:false})?.isFile())
        throw Error("Missing licensed Outcast or JK2MV assets");
      if(homes.has(port))throw Error("Outcast port still in use");
      const home=fs.mkdtempSync(path.join(os.tmpdir(),"pb-jk2-room-"));
      homes.set(port,home);
      if(ctx.rconPassword){
        if(!/^[a-zA-Z0-9_-]{12,128}$/.test(ctx.rconPassword)){cleanup(port);throw Error("Invalid console credential");}
        fs.mkdirSync(path.join(home,"base"),{mode:0o700});
        fs.writeFileSync(path.join(home,"base","private.cfg"),'set rconpassword "'+ctx.rconPassword+'"\n',{mode:0o600});
      }
    },
    cwd:port=>homes.get(port) || "/",
    spawnEnv:port=>homes.has(port)?{HOME:homes.get(port)}:{},
    cleanupTestConfig:cleanup,
    cleanup,
    args(port,ctx) {
      check(ctx);
      if(ctx.customerOwned)return []; // Only the typed handoff can start a customer process.
      const s=ctx.settings||{};
      const map=maps.has(s.map)?s.map:"ffa_bespin";
      const num=(v,d,min,max)=>Number.isInteger(v)?Math.min(max,Math.max(min,v)):d;
      const set=(k,v)=>["+set",k,String(v)];
      const mode=modes[map.split("_")[0]];
      const home=homes.get(port);
      const slots=num(s.maxPlayers??s.sv_maxclients,12,2,32);
      const target=num(s.botFill,0,0,slots-1);
      const perTeam=mode===7 || (mode===0 && s.g_gametype===5);
      return [
        ...set("dedicated",1),...set("net_port",port),...set("fs_basepath",base),
        ...(home?set("fs_homepath",home):[]),
        ...set("sv_hostname",String(ctx.name||"PlayBound").replace(/[^a-zA-Z0-9 ._-]/g,"").slice(0,48)||"PlayBound"),
        ...set("sv_allowDownload",0),...set("sv_maxclients",slots),
        ...(Number.isInteger(s.botFill) && mode!==3 ? [...set("bot_enable",1),...set("bot_minplayers",perTeam?Math.floor(target/2):target)] : []),
        ...set("g_gametype",mode===0 && s.g_gametype===5?5:mode),
        ...Object.entries(roomRules(slug,s)).flatMap(([k,v])=>set(k,v)),
        ...set("fraglimit",num(s.fraglimit,20,0,200)),...set("timelimit",num(s.timelimit,0,0,180)),
        ...set("capturelimit",num(s.capturelimit,8,0,99)),...set("g_friendlyFire",s.g_friendlyFire?1:0),
        ...(ctx.rconPassword?["+exec","private.cfg"]:[]),"+map",map
      ];
    }
  };
}

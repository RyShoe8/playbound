import fs from "node:fs";
import path from "node:path";
import dgram from "node:dgram";

export const utPort = 27770;
export const utMaps = ["DM-Deck16][","DM-Agony","DM-Codex","DM-Conveyor","DM-Barricade","CTF-Face","CTF-Coret","CTF-Gauntlet","CTF-LavaGiant","CTF-November"];

export function tournamentRecipe(gamesRoot) {
  const root = path.join(gamesRoot,"unreal-tournament");
  const system = path.join(root,"System");
  const file = path.join(system,"PlayBoundStaging.ini");
  let created = false;
  function settings(port,ctx) {
    if (port!==utPort || !ctx.testSpawn || ctx.customerOwned) throw Error("Private UT staging only");
    const {map=utMaps[0], maxPlayers=12}=ctx.settings||{};
    if (!utMaps.includes(map) || !Number.isInteger(maxPlayers) || maxPlayers<2 || maxPlayers>16) throw Error("Invalid UT settings");
    return {map,maxPlayers};
  }
  return {
    portStart:utPort,portEnd:utPort+1,portSpan:2,portStride:2,protocol:"udp",
    binaries:[path.join(system,"ucc-bin")],cwd:()=>system,
    spawnEnv:()=>({HOME:root,LD_LIBRARY_PATH:system}),
    prepareSpawn(port,ctx) {
      const {map,maxPlayers}=settings(port,ctx);
      const original=path.join(system,"Default.ini");
      if (fs.realpathSync(original)!==path.resolve(original) || !fs.statSync(path.join(root,"Maps",map+".unr")).isFile()) throw Error("Missing UT files");
      if (process.platform==="linux") fs.chmodSync(system,0o700);
      const name=String(ctx.name||"PlayBound").replace(/[^a-zA-Z0-9 ._-]/g,"").trim().slice(0,30)||"PlayBound";
      const ini=fs.readFileSync(original,"latin1").split(/\r?\n/)
        .filter(line=>!/^ServerActors=(?!IpServer\.UdpServerQuery$)|^(?:AdminPassword|GamePassword|MaxPlayers|MinPlayers)=/i.test(line))
        .map(line=>/^ServerName=/i.test(line)?"ServerName="+name:/^Port=/i.test(line)?"Port="+port:
          /^\[Engine\.GameInfo\]/i.test(line)?line+"\nMaxPlayers="+maxPlayers+"\nMinPlayers=0":line).join("\n");
      fs.writeFileSync(file,ini,{encoding:"latin1",flag:"wx",mode:0o600});
      created=true;
    },
    args(port,ctx) {
      const {map,maxPlayers}=settings(port,ctx);
      const mode=map.startsWith("CTF-")?"CTFGame":"DeathMatchPlus";
      return ["server",map+".unr?game=Botpack."+mode+"?MaxPlayers="+maxPlayers+"?MinPlayers=0","ini="+path.basename(file),"-nohomedir","-multihome=127.0.0.1","-port="+port];
    },
    cleanupTestConfig() {
      if (created && fs.realpathSync(system)===path.resolve(system)) fs.rmSync(file,{force:true});
      created=false;
    }
  };
}

export function parseUTInfo(data) {
  const fields = data.toString("latin1").split("\\");
  const read = key => fields.findIndex((x,i)=>i%2===1 && x.toLowerCase()===key);
  const count = key => {
    const i=read(key);
    return i>0 && /^\d+$/.test(fields[i+1]) ? Number(fields[i+1]) : NaN;
  };
  const players=count("numplayers"),maxPlayers=count("maxplayers");
  return players>=0 && players<=maxPlayers && maxPlayers<=16 && maxPlayers>=2 ? {players,maxPlayers,bots:0}:null;
}

export async function tournamentOccupancy(port) {
  if (!Number.isInteger(port) || port<utPort || port>27788 || (port-utPort)%2) return null;
  return new Promise(resolve=>{
    const socket=dgram.createSocket("udp4");
    let finished=false;
    function finish(value) {
      if (finished) return;
      finished=true;
      clearTimeout(timer);
      socket.close();
      resolve(value);
    }
    const timer=setTimeout(()=>finish(null),1500);
    socket.on("error",()=>finish(null));
    socket.on("message",(data,from)=>{
      if (from.address==="127.0.0.1" && from.port===port+1) finish(parseUTInfo(data));
    });
    socket.send(Buffer.from("\\info\\"),port+1,"127.0.0.1");
  });
}

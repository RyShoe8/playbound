import fs from "node:fs";
import path from "node:path";

export const spadesPort = 32887;
export function openSpadesRecipe(gamesRoot) {
  const root = path.join(gamesRoot, "openspades");
  const lib = path.join(root, "lib");
  const room = path.join(root, ".pb-test");
  let created = false;
  function config(port, ctx) {
    if (port !== spadesPort || ctx.customerOwned || !ctx.testSpawn) throw Error("Private OpenSpades staging only");
    const {map="classicgen", gameMode="ctf", maxPlayers=16} = ctx.settings || {};
    if (!["classicgen","random"].includes(map) || !["ctf","tc"].includes(gameMode) ||
        !Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 32) throw Error("Invalid OpenSpades settings");
    return {
      name: String(ctx.name || "PlayBound").replace(/[^a-zA-Z0-9 ._-]/g,"").trim().slice(0,30) || "PlayBound",
      network_interface: "127.0.0.1", port, master:false, ip_getter:"", release_notifications:false,
      max_players:maxPlayers, game_mode:gameMode, rotation:[map],
      scripts:gameMode==="ctf" && process.env.PLAYBOUND_OPENSPADES_CTF_REVIEW==="1" ? ["pb_ctf_review"] : [],
      status_server:{enabled:true,host:"127.0.0.1",port:port-1,logging:false},
      bans:{publish:false}, ssh:{enabled:false}, irc:{enabled:false}
    };
  }
  return {
    binaries:[path.join(lib,"piqueserver","__main__.py")],
    resolveBinary: () => fs.existsSync(path.join(lib,"piqueserver","__main__.py")) && fs.existsSync("/usr/bin/python3") ? "/usr/bin/python3" : null,
    portStart:spadesPort, portEnd:spadesPort, protocol:"udp", startupReadyTimeoutMs:90000,
    cwd:()=>room,
    spawnEnv:()=>({HOME:room,PYTHONPATH:lib}),
    prepareSpawn(port,ctx) {
      const data=config(port,ctx);
      if (fs.realpathSync(lib)!==path.resolve(lib)) throw Error("Unsafe OpenSpades library");
      fs.mkdirSync(room,{mode:0o700});
      created = true;
      fs.mkdirSync(path.join(room,"maps"),{mode:0o700});
      // Map generators are executable Python. Only copy the package's built-in generators.
      const file=data.rotation[0]+".txt";
      const src=path.join(lib,"piqueserver","config","maps",file);
      if (fs.realpathSync(src)!==path.resolve(src)) throw Error("Invalid map generator");
      fs.copyFileSync(src,path.join(room,"maps",file),fs.constants.COPYFILE_EXCL);
      if (data.scripts.length) {
        fs.mkdirSync(path.join(room,"scripts"),{mode:0o700});
        fs.copyFileSync(new URL("./pb_ctf_review.py",import.meta.url),path.join(room,"scripts","pb_ctf_review.py"),fs.constants.COPYFILE_EXCL);
      }
      fs.writeFileSync(path.join(room,"config.json"),JSON.stringify(data),{flag:"wx",mode:0o600});
    },
    args(port,ctx) {
      config(port,ctx);
      return ["-B","-S","-P","-m","piqueserver","-d",room];
    },
    cleanupTestConfig() {
      if (created && fs.existsSync(room) && fs.realpathSync(room)===path.resolve(room)) {
        fs.rmSync(room,{recursive:true,force:true});
        created = false;
      }
    },
  };
}

export async function openSpadesOccupancy(port) {
  if (!Number.isInteger(port) || port<spadesPort || port>32905 || (port-spadesPort)%2) return null;
  try {
    const r=await fetch("http://127.0.0.1:"+ (port-1) +"/json",{redirect:"error",signal:AbortSignal.timeout(2000)});
    if (!r.ok) return null;
    const {players,maxPlayers}=await r.json();
    return Array.isArray(players) && Number.isInteger(maxPlayers) && maxPlayers>=2 && maxPlayers<=32 && players.length<=maxPlayers
      ? {players:players.length,maxPlayers,bots:0} : null;
  } catch {return null;}
}

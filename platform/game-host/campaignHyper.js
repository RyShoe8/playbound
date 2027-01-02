// Hypersomnia runs its own two-player tournament, in which each player is
// known by a signing key. The launcher makes the key from the seat ticket, so
// the server lets only these two in and keeps each place for its owner.
import {createHash,createPrivateKey,createPublicKey} from "node:crypto";

const WIN=7;
/** launcher/services/hyperSeat.js makes the same key from the ticket. */
export const hyperSeed=code=>createHash("sha256").update("playbound-hypersomnia-seat:"+code).digest();
export function hyperSeat(code){
  const key=createPrivateKey({key:Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),hyperSeed(code)]),format:"der",type:"pkcs8"});
  return createPublicKey(key).export({format:"der",type:"spki"}).subarray(-32).toString("hex");
}

/** A restarted room with the same arguments carries on with the same match. */
export function hyperArgs({attempt,map,seats},args,folder){
  const at=args.indexOf("--appdata-dir");
  if(at!==args.length-2||!args.includes("--dedicated-server")||!/^\d{4,5}$/.test(args[args.indexOf("--server-port")+1])||!args.includes("--no-update-on-launch")||args.some(a=>a.startsWith("--tournament")))
    throw Error("Duel recipe changed");
  return [...args.slice(0,at),"--appdata-dir",folder,
    "--tournament-teams",seats.map((code,i)=>"Player "+(i+1)+"=0x"+hyperSeat(code)).join("; "),
    "--tournament-maps",map,"--tournament-name",attempt,"--tournament-round-1-max-wait","off",
    "--tournament-spectator-slots","0","--tournament-page","off"];
}
export const hyperConfig=args=>JSON.stringify({
  // A tournament takes its port from here, whatever the arguments say.
  server_start:{port:Number(args[args.indexOf("--server-port")+1]),slots:2},
  self_update:{update_on_launch:false},
  server:{
    server_name:"PlayBound campaign",allow_webrtc_clients:false,
    // Keep the room off the public list and its result off the public ladder.
    notified_server_list:"",suppress_new_community_server_webhook:true,
    daily_autoupdate:false,sync_all_external_arenas_on_startup:false,
    // The side that attacks changes at half-time. Level at the end plays on until somebody leads by two.
    max_team_score:WIN,allow_overtime:true,
    ranked:{countdown_time:10,rejoin_time_limit:300,max_rejoins:20},
  },
  // Ranked rooms drop a player after a second and a half without a packet. Give home connections longer.
  instance_vars:{ranked:{client_network_timeout_secs:10}},
  server_private:{report_ranked_match_url:"",report_ranked_match_aux_endpoints:[]},
},null,2)+"\n";

/** Reads the server's own output. `save` gets the winner, the length and the rounds each player won. */
export function hyperObserver(seats,save,now=Date.now){
  const accounts=seats.map(code=>"key_"+hyperSeat(code));
  let pending="",began=null,done=false;
  function line(text){
    // Chat and names never start a line, so nobody can write one of these.
    const event=/^\[\d\d:\d\d:\d\d\] (?:\[[^\]]{1,16}\] )?SERVER_EVENT match_(start|end): (\{.*\})$/.exec(text);
    if(!event||done)return;
    const teams=JSON.parse(event[2]);
    const scores=new Map();
    for(const team of [teams.team_1,teams.team_2]){
      const seat=team?.players?.length===1?accounts.indexOf(team.players[0].account):-1;
      if(seat>=0)scores.set(seat,team.score);
    }
    if(scores.size!==2)return;
    if(event[1]==="start"){began??=now();return;}
    const rounds=[scores.get(0),scores.get(1)];
    if(began===null||!rounds.every(n=>Number.isSafeInteger(n)&&n>=0&&n<1000)||
      // The server names its winner first. Somebody who walks out while ahead leaves the match open.
      teams.team_1.score<=teams.team_2.score)return;
    done=true;
    save(rounds[0]>rounds[1]?0:1,Math.min(7200,Math.max(1,Math.ceil((now()-began)/1000))),
      rounds.map(score=>({score,kills:0,deaths:0})));
  }
  return chunk=>{
    const lines=(pending+chunk).split(/\r?\n/);
    pending=lines.pop().slice(-65536);
    for(const text of lines)try{line(text);}catch{/* a broken line is not a result */}
  };
}

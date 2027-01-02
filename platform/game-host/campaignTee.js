// Teeworlds tells its local console who joined, who fell and when a match
// starts over. A campaign room listens there, since the game never prints a
// winner by itself and only that console can remove a stranger.
import net from "node:net";
import {createHash} from "node:crypto";

/** The name each seat plays under. launcher/services/teeSeat.js makes the same one from its ticket. */
export const teeSeat=code=>"pb-"+createHash("sha256").update("playbound-tee-seat:"+code).digest("hex").slice(0,12);
/** The local console's password. The tickets are private, so it is too. */
export const teePassword=seats=>createHash("sha256").update("playbound-tee-console:"+seats).digest("hex").slice(0,24);

const LIMIT=15,MINUTES=10;
/** A suicide costs a point. Time runs on past a level score until someone leads. */
export const teeConfig=(map,port,password)=>[
  'sv_name "PlayBound campaign"','sv_motd ""',"sv_register 0","sv_map "+map,"sv_gametype dm",
  // Two spare places, so a stranger can be shown out without holding a seat.
  "sv_max_clients 4","sv_player_slots 2","sv_scorelimit "+LIMIT,"sv_timelimit "+MINUTES,"sv_matches_per_map 100",
  "sv_vote_kick 0","sv_vote_spectate 0","sv_inactivekick_time 0","sv_strict_spectate_mode 1",
  "ec_bindaddr localhost","ec_port "+port,"ec_password "+password,"ec_output_level 2","",
].join("\n");

/**
 * Follows one room's console. `order` runs a command there and `save` gets the
 * winning seat, the length and both score lines of the finished match.
 */
export function teeReferee(seats,order,save,now=Date.now){
  const names=seats.map(teeSeat),held=new Map();
  let match=null,done=false;
  const both=()=>new Set(held.values()).size===2;
  function settle(){
    const [a,b]=match.players;
    if(a.score===b.score)return false;
    done=true;
    save(a.score>b.score?0:1,Math.max(1,Math.ceil((now()-match.began)/1000)),match.players);
    return true;
  }
  return line=>{
    // Chat has its own label, so nobody can type one of these.
    const text=/^\[[\d: -]+\]\[game\]: (.*)$/.exec(line)?.[1];
    if(done||!text)return;
    const join=/^team_join player='(\d+):(.*)' team=-?\d+$/.exec(text);
    if(join){
      const seat=names.indexOf(join[2]);
      if(seat<0||[...held].some(([slot,s])=>s===seat&&slot!==join[1]))return order("kick "+join[1]+" This room is reserved");
      held.set(join[1],seat);
      // The first player in has been warming up. Start over for both.
      if(both()){match=null;order("restart 10");}
      return;
    }
    const left=/^leave player='(\d+):/.exec(text);
    if(left){
      // The score goes with the player, so the match can't count any more.
      if(held.delete(left[1]))match=null;
      return;
    }
    if(text.startsWith("start match type='DM' ")){
      // A new match follows ten seconds after time ran out on the last one.
      if(match&&settle())return;
      match=both()?{began:now(),players:[0,1].map(()=>({score:0,kills:0,deaths:0}))}:null;
      return;
    }
    const kill=match&&/^kill killer='(-?\d+):[^']*:.*' victim='(\d+):[^']*:.*' weapon=(-?\d+) special=-?\d+$/.exec(text);
    // Changing sides or leaving is no one's point.
    if(!kill||kill[3]==="-3")return;
    const by=match.players[held.get(kill[1])],fell=match.players[held.get(kill[2])];
    if(!fell)return;
    fell.deaths++;
    if(by===fell)fell.score--;
    else if(by){by.score++;by.kills++;}
    if(Math.max(...match.players.map(p=>p.score))>=LIMIT)settle();
  };
}

/** Listens to one room's console for as long as the room runs. Returns a function that stops. */
export function openTee({port,seats,save}){
  let socket,timer,closed=false;
  const referee=teeReferee(seats,text=>socket?.write(text+"\n"),save);
  function connect(){
    let pending="";
    socket=net.connect(port,"127.0.0.1",()=>socket.write(teePassword(seats)+"\n"));
    socket.on("error",()=>{});
    socket.on("data",data=>{
      const lines=(pending+String(data).replaceAll("\0","")).split(/\r?\n/);
      pending=lines.pop();
      if(pending.length>16384)pending="";
      for(const line of lines)referee(line);
    });
    // The room may still be starting.
    socket.on("close",()=>{if(!closed)timer=setTimeout(connect,500);});
  }
  connect();
  return ()=>{closed=true;clearTimeout(timer);socket.destroy();};
}

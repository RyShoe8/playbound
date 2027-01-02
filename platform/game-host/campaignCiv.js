// Freeciv answers on its own console. This lets in the two seats by the names
// made from their tickets, starts the game once both are there, holds the turn
// while one of them is away and reads the final scores.
import {createHash,randomBytes} from "node:crypto";

const TURNS=50,SECONDS=90,PICK=60_000;
/** launcher/services/campaignJoin.js makes the same name from the ticket. */
export const civSeat=code=>"pb"+createHash("sha256").update("playbound-freeciv-seat:"+code).digest("hex").slice(0,14);

/** Each world always comes out the same. */
export const civWorlds={
  valley:["landmass 75","generator RANDOM","startpos ALL","mapseed 7"],
  islands:["landmass 40","generator FAIR","mapseed 9"],
  winter:["landmass 70","temperature 15","generator RANDOM","startpos ALL","mapseed 4"],
};
export const civConfig=map=>[
  "cmdlevel info new","cmdlevel info first",
  ...["aifill 0","minplayers 2","maxplayers 4","allowtake \"\"","mapsize PLAYER","tilesperplayer 150","wrap \"\"","startunits ccwwx",
    ...civWorlds[map],"barbarians DISABLED","animals 0","endturn "+TURNS,"timeout "+SECONDS,"turnblock ENABLED",
    "autosaves \"\"","scorelog DISABLED"].map(line=>"set "+line),
].join("\n")+"\n";

/** `order` writes one console line and `save` gets the winner, the length and the scores. */
export function civReferee(seats,order,save,{now=Date.now,token=randomBytes(8).toString("hex")}={}){
  const names=seats.map(civSeat),here=new Set();
  let paired=null,began=null,over=false,done=false,round=0,asked=null;
  // The marker is private, so nothing a player types can look like an answer.
  function ask(){
    asked={round:++round,users:new Map(),scores:new Map()};
    order("list players");
    order(`lua cmd for p in players_iterate() do log.normal('${token} ${round} '..p:civilization_score()..' '..p.name) end log.normal('${token} ${round} end '..game.current_turn())`);
  }
  function settle(){
    const scores=names.map(name=>asked.scores.get(asked.users.get(name)));
    // Somebody missing, or a level score, leaves the match open.
    if(scores.some(s=>!Number.isSafeInteger(s))||(typeof over!=="string"&&scores[0]===scores[1]))return;
    const winner=typeof over==="string"?names.findIndex(name=>asked.users.get(name)===over):scores[0]>scores[1]?0:1;
    if(winner<0)return;
    done=true;
    save(winner,Math.min(7200,Math.max(1,Math.ceil((now()-began)/1000))),scores.map(score=>({score,kills:0,deaths:0})));
  }
  function read(line){
    if(done)return;
    const text=line.replace(/^(?:> )?(?:\d: )?/,"");
    const joined=/^(\S+) has connected from \S+\.$/.exec(text);
    if(joined){
      if(!names.includes(joined[1]))return order("cut "+joined[1]);
      here.add(joined[1]);
      if(here.size===2){paired??=now();if(began!==null)order("set timeout "+SECONDS);}
      return;
    }
    const left=/^Lost connection: (\S+) from /.exec(text);
    if(left){
      if(!here.delete(left[1]))return;
      // With no clock the turn waits for both, so nobody loses one to a dropped line.
      if(began===null)paired=null;
      else if(!over)order("set timeout 0");
      return;
    }
    if(began!==null&&!over){
      const victory=/^Game ended in (?:\w+ )*victory for (.+)\.$/.exec(text);
      if(victory||text==="Game ended as the turn limit was exceeded."){over=victory?victory[1]:true;ask();return;}
    }
    if(!asked)return;
    const player=/^(.+) \[#[0-9a-f]{6}\]: .*, user (\S+?)(?:,.*)?$/.exec(text);
    if(player&&names.includes(player[2]))asked.users.set(player[2],player[1]);
    if(!text.startsWith(token+" "+asked.round+" "))return;
    const answer=text.slice(token.length+String(asked.round).length+2);
    const turn=/^end (\d+)(?:\.0)?$/.exec(answer);
    if(turn){if(Number(turn[1])>0)began??=now();if(over)settle();return;}
    const score=/^(-?\d{1,6})(?:\.0)? (.+)$/.exec(answer);
    if(score)asked.scores.set(score[2],Number(score[1]));
  }
  /** Runs every few seconds. Both get a minute to choose a nation before the game starts itself. */
  function tick(){
    if(done||over||began!==null||here.size<2)return;
    if(now()-paired>PICK)order("start");
    ask();
  }
  return {read,tick};
}

/** Follows one room's output for as long as it runs. */
export function openCiv({child,seats,save}){
  const referee=civReferee(seats,line=>child.stdin?.writable&&child.stdin.write(line+"\n"),save);
  child.stdin?.on("error",()=>{});
  for(const stream of [child.stdout,child.stderr]){
    let pending="";
    stream?.on("data",chunk=>{
      const lines=(pending+chunk).split(/\r?\n/);
      pending=lines.pop().slice(-16384);
      for(const line of lines)referee.read(line);
    });
  }
  const timer=setInterval(referee.tick,5000);
  child.once("exit",()=>clearInterval(timer));
}

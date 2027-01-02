// A Hedgewars server only passes the players' moves along, so it never knows
// who won. It does pass on every move, and the game can play them back without
// a screen and name the winner. That is how the official server checks its own
// rated rounds. A host on this machine opens the room, sets the match up,
// keeps the moves and has the game play them back. A small door on the room's
// port lets the two seats in by name and walks them straight into the room.
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";

/** The name each seat plays under. launcher/services/hogSeat.js makes the same one from its ticket. */
export const hogSeat=code=>"pb-"+createHash("sha256").update("playbound-hog-seat:"+code).digest("hex").slice(0,16);
const HOST="PlayBound",ROOM="PlayBound campaign",PROTO="59",HOGS=4,HEALTH="100";

/** The look of each map, from its map.cfg. */
const theme=map=>map==="Hammock"?"Nature":map;
// The game's own "Default" scheme and weapons, as its room page sends them.
const scheme=["Default",...Array.from({length:25},(_,i)=>String(i===11)),
  "100","45",HEALTH,"15","5","3","4","0","2","0","35","25","47","5","100","100","0","!"];
const ammo=["93919294221991210322351110012000000002111001010111110001000","04050405416006555465544647765766666661555101011154111111107",
  "00000000000002055000000400070040000000002200000006000200000","13111103121111111231141111111111111112111111111111111111111"];
export const hogConfig=(map,seed)=>[["SEED",seed],["MAP",map],["MAPGEN","0"],["MAZE_SIZE","0"],["TEMPLATE","0"],["FEATURE_SIZE","12"],
  ["THEME",theme(map)],["SCRIPT","Normal"],["AMMO","Default",ammo.join("")],["SCHEME",...scheme]];

/** One engine message: its length, then the text. */
const pack=text=>{const body=Buffer.isBuffer(text)?text:Buffer.from(text);return Buffer.concat([Buffer.from([body.length]),body]);};
/** The engine messages inside one EM packet, without chat and the ones that only keep the clock going. */
export function moves(text){
  const all=Buffer.from(text,"base64"),kept=[];
  for(let at=0;at<all.length;at+=all[at]+1){
    const one=all.subarray(at,at+all[at]+1);
    if(one.length<2||one.length!==one[0]+1)return null;
    if(one[1]!==43&&one[1]!==115)kept.push(one);
  }
  return kept;
}
/** A recording the game can play back. The order of the teams decides who starts. */
export function hogRecording(map,seed,teams,played){
  const weapons=["eammloadt","eammprob","eammdelay","eammreinf"].map((name,i)=>pack(name+" "+ammo[i]));
  const numbers=["e$damagepct 100","e$turntime 45000","e$sd_turns 15","e$casefreq 5","e$minestime 3000","e$minesnum 4","e$minedudpct 0","e$explosives 2",
    "e$airmines 0","e$healthprob 35","e$hcaseamount 25","e$waterrise 47","e$healthdec 5","e$ropepct 100","e$getawaytime 100","e$worldedge 0"];
  return Buffer.concat([
    ...["TD","emap "+map,"etheme "+theme(map),"eseed "+seed,"e$gmflags 8192",...numbers,"e$template_filter 0","e$feature_size 12","e$mapgen 0"].map(pack),
    ...teams.flatMap(team=>[...weapons,pack("eammstore"),pack("eaddteam <hash> "+(Number(team.color)+1)*2113696+" "+team.name),pack("erdriven"),pack("efort "+team.fort),
      ...team.hogs.slice(0,HOGS).flatMap(([name,hat])=>[pack("eaddhh 0 "+HEALTH+" "+name),pack("ehat "+hat)])]),
    // The last hog falls after the last move, so the clock has to run on for another minute or two.
    ...played,pack(Buffer.from([35,255,255])),pack(Buffer.from([43,255,255])),pack("!"),
  ]);
}
/** The winning team's name from what the game prints, or null without a single winner. */
export function hogWinner(text,names){
  const lines=text.split(/\r?\n/),at=lines.findLastIndex((line,i)=>line==="WINNERS"&&lines[i+1]==="1"&&names.includes(lines[i+2]));
  if(at<0)return null;
  const seat=names.indexOf(lines[at+2]);
  return seat<0?null:seat;
}

/** Cuts a stream into the server's messages. Each is a list of lines. */
function reader(each,max=1<<20){
  let pending="";
  return data=>{
    pending+=data;
    const parts=pending.split("\n\n");
    pending=parts.pop();
    if(pending.length>max)throw Error("Message too long");
    for(const part of parts)each(part.split("\n"));
  };
}

/**
 * The room's host. `send` writes to the server, `judge` plays a recording back
 * and answers with the winning seat and `save` gets a finished match.
 */
export function hogHost({seats,map,send,judge,save,now=Date.now,seedFor}){
  const names=seats.map(hogSeat),inRoom=new Set(),ready=new Set();
  let teams=[],round=null,rounds=0,done=false,seed="";
  const teamOf=name=>teams.filter(team=>team.owner===name);
  function setUp(){
    seed=seedFor(++rounds);
    for(const line of hogConfig(map,seed))send("CFG",...line);
  }
  function tryStart(){
    if(done||round||!names.every(name=>inRoom.has(name)&&ready.has(name)&&teamOf(name).length===1))return;
    for(const [i,team] of teams.entries()){
      team.color=String(i*5);
      send("TEAM_COLOR",team.name,team.color);
      send("HH_NUM",team.name,String(HOGS));
    }
    send("START_GAME");
  }
  async function finish(){
    const {began,played,line,ended}=round;
    // Everybody has to see the round through, or it doesn't count.
    const seat=ended.size===2&&!round.broken?await judge(hogRecording(map,seed,line,played),names.map(name=>line.find(team=>team.owner===name).name)):null;
    const seconds=Math.ceil((now()-began)/1000);
    round=null;
    if(seat===0||seat===1){done=true;save(seat,Math.min(7200,Math.max(1,seconds)));return;}
    // A draw or a lost player means another go.
    setUp();
  }
  return ([kind,...rest])=>{
    if(kind==="PING")return send("PONG");
    if(kind==="CONNECTED"){send("NICK",HOST);send("PROTO",PROTO);return;}
    if(kind==="LOBBY:JOINED"&&rest.includes(HOST)&&!rounds){send("CREATE_ROOM",ROOM);setUp();return;}
    if(kind==="JOINED"){
      for(const name of rest){
        if(names.includes(name))inRoom.add(name);
        else if(name!==HOST)send("KICK",name);
      }
      return;
    }
    if(kind==="LEFT"){
      inRoom.delete(rest[0]);ready.delete(rest[0]);
      teams=teams.filter(team=>team.owner!==rest[0]);
      if(round&&names.includes(rest[0])&&!round.ended.has(rest[0])){
        round.broken=true;
        round.ended.add(rest[0]);
        if(names.every(name=>round.ended.has(name)))void finish();
      }
      return;
    }
    if(kind==="ADD_TEAM"){
      // name, grave, fort, voice, flag, owner, difficulty, then each hog's name and hat.
      const [name,,fort,,,owner,level,...hogs]=rest;
      const team={name,fort,owner,color:"0",hogs:[]};
      for(let i=0;i+1<hogs.length;i+=2)team.hogs.push([hogs[i],hogs[i+1]]);
      teams.push(team);
      // One team each, played by hand.
      if(level!=="0"||teamOf(owner).length>1)send("KICK",owner);
      else tryStart();
      return;
    }
    if(kind==="REMOVE_TEAM"){teams=teams.filter(team=>team.name!==rest[0]);return;}
    if(kind==="CLIENT_FLAGS"){
      const [flags,...who]=rest;
      for(const name of who)if(names.includes(name)){
        if(flags==="+r")ready.add(name);
        if(flags==="-r")ready.delete(name);
        if(flags==="-g"&&round){
          round.ended.add(name);
          if(names.every(seat=>round?.ended.has(seat)))void finish();
        }
      }
      return tryStart();
    }
    if(kind==="RUN_GAME"){
      if(done)return;
      round={began:now(),played:[],line:teams.map(team=>({...team})),ended:new Set(),broken:false};
      return;
    }
    // Once somebody has seen the end, what follows is only people leaving.
    if(kind==="EM"&&round&&!round.ended.size)for(const text of rest){
      const kept=moves(text);
      if(kept)round.played.push(...kept);
      else round.broken=true;
    }
  };
}

/** Plays a recording back without a screen or sound. Answers with the winning seat or null. */
export function playBack({binary,data,folder,env,run=spawn,limit=120_000}){
  return (recording,names)=>new Promise(resolve=>{
    const file=path.join(folder,"match.hwd");
    fs.writeFileSync(file,recording,{mode:0o600});
    const child=run(binary,[file,"--user-prefix",folder,"--prefix",data,"--nomusic","--nosound","--stats-only"],{env,stdio:["ignore","ignore","pipe"]});
    let text="";
    // The game names the winner among its messages on stderr, near the end.
    child.stderr.on("data",chunk=>{text=(text+chunk).slice(-(1<<16));});
    const timer=setTimeout(()=>child.kill("SIGKILL"),limit);
    child.once("error",()=>{clearTimeout(timer);resolve(null);});
    child.once("close",()=>{clearTimeout(timer);resolve(hogWinner(text,names));});
  });
}

/** The room's public port. Only the two seats get past it, and they land in the room. */
export function openDoor({port,inner,names}){
  const held=new Map(),open=new Set();
  let next=0;
  const door=net.createServer(front=>{
    if(open.size>=16)return front.destroy();
    open.add(front);
    // The server limits how often one address may join, so everybody gets their own.
    const back=net.connect({port:inner,host:"127.0.0.1",localAddress:"127.0."+(1+(next>>8)%250)+"."+(1+next++%250)});
    let seat=null,entered=false;
    const end=()=>{open.delete(front);if(seat&&held.get(seat)===front)held.delete(seat);front.destroy();back.destroy();};
    for(const socket of [front,back]){socket.setEncoding("utf8");socket.on("error",end);socket.on("close",end);}
    const timer=setTimeout(()=>{if(!seat)end();},20_000);
    timer.unref();
    const pass=(socket,data)=>{
      // A stalled reader must not fill this machine's memory.
      if(!socket.write(data)&&socket.writableLength>8<<20)end();
    };
    const fromPlayer=reader(line=>{
      if(line[0]==="NICK"){
        if(seat)return;
        if(!names.includes(line[1])){front.end("BYE\nThis room is reserved\n\n");return end();}
        // Somebody who comes back takes over from their old connection.
        held.get(line[1])?.destroy();
        seat=line[1];
        held.set(seat,front);
      }
      if(line[0]==="CREATE_ROOM"||(!seat&&!["PROTO","PONG","QUIT"].includes(line[0])))return;
      pass(back,line.join("\n")+"\n\n");
    });
    const fromServer=reader(line=>{
      pass(front,line.join("\n")+"\n\n");
      if(!entered&&line[0]==="LOBBY:JOINED"&&line.includes(seat)){entered=true;pass(back,"JOIN_ROOM\n"+ROOM+"\n\n");}
    });
    const safe=read=>data=>{try{read(data);}catch{end();}};
    front.on("data",safe(fromPlayer));
    back.on("data",safe(fromServer));
  });
  door.on("error",()=>console.warn("The Hedgewars room could not use port "+port));
  door.listen(port);
  return ()=>{door.close();for(const socket of open)socket.destroy();};
}

/** Runs the host and the door for as long as the room runs. Returns a function that stops. */
export function openHogs({port,inner,map,seats,judge,save}){
  let socket,timer,shut,closed=false;
  function connect(){
    socket=net.connect({port:inner,host:"127.0.0.1"});
    socket.setEncoding("utf8");
    const host=hogHost({seats,map,judge,save,seedFor:n=>"{"+createHash("sha256").update(seats+":"+map+":"+n).digest("hex").slice(0,32)+"}",
      send:(...line)=>socket.write(line.join("\n")+"\n\n")});
    const read=reader(line=>{
      host(line);
      // Nobody gets in before the room is there.
      if(line[0]==="JOINED"&&!shut&&!closed)shut=openDoor({port,inner,names:seats.map(hogSeat)});
    },8<<20);
    socket.on("data",data=>{try{read(data);}catch{socket.destroy();}});
    socket.on("error",()=>{});
    socket.on("close",()=>{if(!closed&&!shut)timer=setTimeout(connect,500);});
  }
  connect();
  return ()=>{closed=true;clearTimeout(timer);socket.destroy();shut?.();};
}

// Red Eclipse doesn't print its final scores. It reports them to the account
// server it signs in to, which is also what decides who may join. A campaign
// room gets a small account server of its own on this machine. It knows the two
// ticket holders, turns everyone else away and hears the result.
import net from "node:net";
import {createECDH,createHash} from "node:crypto";

const CURVE="prime192v1",ZEROES=/^0+/;

/** The account each seat signs in with. launcher/services/eclipseSeat.js makes the same one from its ticket. */
export const eclipseSeat=code=>({
  name:"pb-"+createHash("sha256").update("playbound-eclipse-name:"+code).digest("hex").slice(0,16),
  // One byte short of the curve, so every key is a valid one.
  key:createHash("sha256").update("playbound-eclipse-seat:"+code).digest("hex").slice(0,46),
});

/** Everyone for themselves, with one point for each frag. */
const MODE=2,RULES=16385;

/**
 * The room's settings. Loading a map can take a minute on a slow computer, and
 * the game gives up on a player after a few seconds. The long waits prevent
 * that: without them, somebody who loads slowly can never spawn.
 */
export const eclipseConfig=(map,port)=>Object.entries({
  servertype:3,servermaster:'"127.0.0.1"',servermasterport:port,serveraccountname:"playbound",serveraccountpass:1,httpserver:0,
  sv_serverclients:2,sv_serverspectators:2,sv_serverdesc:'"PlayBound campaign"',sv_connectlock:2,
  sv_defaultmode:MODE,sv_defaultmuts:RULES,sv_rotatemode:0,sv_rotatemuts:0,sv_rotatemaps:0,sv_defaultmap:map,
  sv_botbalance:0,sv_botlimit:0,sv_fraglimit:15,sv_timelimit:10,sv_gamepaused:1,sv_waitforplayers:1,
  sv_waitforplayertime:300000,sv_waitforplayerload:300000,sv_waitforplayerinfo:300000,
}).map(([name,value])=>name+" "+value+"\n").join("");

/** A question only the holder of this key can answer, and its answer. */
function challenge(key){
  const seat=createECDH(CURVE),once=createECDH(CURVE);
  seat.setPrivateKey(Buffer.from(key.padStart(48,"0"),"hex"));
  const point=once.generateKeys();
  return {question:(point.at(-1)&1?"-":"+")+point.subarray(1,25).toString("hex").replace(ZEROES,""),
    answer:seat.computeSecret(point).toString("hex").replace(ZEROES,"")};
}

/**
 * Answers one game server's lines. `send` replies to it. `save` gets the
 * winning seat, the length and both score lines of the finished match.
 */
export function eclipseReferee(map,accounts,send,save){
  const asked=new Map();
  let players=0,report=null,done=false;
  const clock=()=>send("sync sv_gamepaused "+(players===2?0:1));
  return {
    account(line){
      const [word,id,value]=line.split(" ");
      if(word==="reqserverauth")return send("succserverauth "+id+" s");
      if(word==="reqauth"){
        const account=accounts.find(a=>a.name===value);
        if(!account)return send("failauth "+id);
        const {question,answer}=challenge(account.key);
        asked.set(id,{account,answer});
        // A server asks for two players at a time. Forget questions nobody answered.
        if(asked.size>16)asked.delete(asked.keys().next().value);
        return send("chalauth "+id+" "+question);
      }
      if(word==="confauth"){
        const held=asked.get(id);
        asked.delete(id);
        if(!held||held.answer!==String(value).toLowerCase().replace(ZEROES,""))return send("failauth "+id);
        send("succauth "+id+" "+held.account.name+" s");
        // Signing in starts the clock again, so put it back.
        return clock();
      }
      if(word!=="stats"||done)return;
      if(line==="stats begin"){report={rows:new Map(),bad:false};return;}
      if(!report)return;
      const game=/^stats game "([^"]*)" (\d+) (\d+) (\d+) /.exec(line);
      if(game){
        report.seconds=Number(game[4]);
        if(game[1]!==map||Number(game[2])!==MODE||Number(game[3])!==RULES)report.bad=true;
        return;
      }
      if(id==="player"){
        // Name, account, score, time alive, frags, deaths, number and time played.
        const row=/^stats player "(?:\^.|[^"^])*" "([^"]*)" (-?\d+) \d+ (\d+) (\d+) \d+ \d+$/.exec(line);
        const seat=accounts.findIndex(a=>a.name===row?.[1]);
        if(seat<0||report.rows.has(seat))report.bad=true;
        else report.rows.set(seat,{score:Number(row[2]),kills:Number(row[3]),deaths:Number(row[4])});
        return;
      }
      if(line!=="stats end")return;
      const {rows,bad,seconds}=report,[a,b]=[rows.get(0),rows.get(1)];
      report=null;
      // A missing seat, an extra player or a tie leaves the match open.
      if(bad||!(seconds>0)||!a||!b||a.score===b.score)return;
      done=true;
      save(a.score>b.score?0:1,seconds,[a,b]);
    },
    /** The server's own output says how many are in. The clock only runs for two. */
    output(line){
      const count=/ has (?:joined|left) the game.* \((?:[^()]*, )?(\d+) players?\)$/.exec(line);
      if(!count)return;
      players=Number(count[1]);
      clock();
    },
  };
}

/** Splits a stream into lines and drops one that never ends. */
function lines(stream,each){
  let pending="";
  stream.on("data",data=>{
    const parts=(pending+data).split(/\r?\n/);
    pending=parts.pop();
    if(pending.length>16384)pending="";
    for(const line of parts)each(line);
  });
}

/** Opens the account server for one room. Returns a function that closes it. */
export function openEclipse({port,map,seats,output,save}){
  let game=null;
  const referee=eclipseReferee(map,seats.map(eclipseSeat),text=>game?.write(text+"\n"),save);
  const server=net.createServer(socket=>{
    // The room holds one connection for as long as it runs.
    if(game)return void socket.destroy();
    game=socket;
    socket.on("error",()=>{});
    socket.on("close",()=>{if(game===socket)game=null;});
    lines(socket,line=>{if(game===socket)referee.account(line);});
  });
  server.on("error",error=>console.warn("Campaign account server: "+error.message));
  server.listen(port,"127.0.0.1");
  lines(output,referee.output);
  return ()=>{game?.destroy();server.close();};
}

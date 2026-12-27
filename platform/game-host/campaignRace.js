// SuperTuxKart never writes down who won. It does tell every player, so the
// race runs behind this small relay on the room's port. The relay lets the two
// ticket holders in, passes their packets on unchanged and notes each racer's
// finish time as the server announces it.
import dgram from "node:dgram";
import {createHash} from "node:crypto";

/** The name each racer drives under. launcher/services/kartSeat.js makes the same one from its ticket. */
export const kartSeat=code=>"pb-"+createHash("sha256").update("playbound-kart-seat:"+code).digest("hex").slice(0,16);

const MAX_VISITORS=16,IDLE=20_000,QUIET=5_000;

/**
 * The messages inside one ENet packet. Returns null for anything unreadable.
 * `split` marks a message cut into pieces, which this doesn't put together.
 */
export function packetMessages(buf){
  if(buf.length<2)return null;
  const flags=buf.readUInt16BE(0);
  if(flags&0x4000)return null;
  const messages=[];
  let at=flags&0x8000?4:2,split=false;
  // Sizes of the fixed-length commands, header included.
  const fixed={1:8,2:48,3:44,4:8,5:4,10:12,11:16};
  while(at<buf.length){
    const type=buf[at]&15;
    if(fixed[type]){at+=fixed[type];continue;}
    const start=type===6?at+6:[7,9].includes(type)?at+8:[8,12].includes(type)?at+24:0;
    if(!start||start>buf.length)return null;
    const size=buf.readUInt16BE(type===6?at+4:at+6);
    if(start+size>buf.length)return null;
    if([8,12].includes(type))split=true;
    else messages.push(buf.subarray(start,start+size));
    at=start+size;
  }
  return at===buf.length?{messages,split}:null;
}

/** Reads fields in order. Throws when the message is shorter than it should be. */
function fields(buf,at){
  const take=n=>{at+=n;if(at>buf.length)throw RangeError("Short message");return at-n;};
  return {
    byte:()=>buf[take(1)],
    short:()=>buf.readUInt16BE(take(2)),
    long:()=>buf.readUInt32BE(take(4)),
    text(){const size=buf[take(1)];return buf.toString("utf8",take(size),at);},
    skip:n=>void take(n),
  };
}

/** The name in a request to join, "" for one we don't accept, or undefined for any other message. */
export function joinName(message){
  if((message[0]&127)!==2||message[1]!==1)return;
  try{
    const read=fields(message,2);
    read.skip(4);
    // The game's own computer drivers say "AI" here.
    if(!read.text().startsWith("SuperTuxKart/"))return "";
    for(let n=read.short();n>0;n--)read.text();
    for(let n=read.short()+read.short();n>0;n--)read.text();
    // One player, no online account and no password.
    if(read.byte()!==1||read.long()!==0||read.long()!==0||read.byte()!==0||read.byte()!==1)return "";
    return read.text();
  }catch{return "";}
}

/**
 * Follows the server's own messages. `save` gets the seat that finished first
 * and both times. The server invents a time for anyone still driving when the
 * race closes. Those lie in the future and are saved as null.
 */
export function raceObserver(track,names,save,now=Date.now){
  let karts=null,loaded="",loadedAt=0,startedAt=0,times=new Map(),done=false;
  return message=>{
    if(done)return;
    const kind=(message[0]&127)<<8|message[1];
    if(kind===0x020a){
      // The same announcement can arrive twice.
      const text=message.toString("latin1");
      if(text===loaded)return;
      loaded=text;loadedAt=now();karts=null;times=new Map();
      try{
        const read=fields(message,2);
        read.skip(5);
        if(read.text()!==track)return;
        read.skip(3);
        if(read.byte()!==2)return;
        const seats=[];
        for(let i=0;i<2;i++){
          seats.push(names.indexOf(read.text()));
          // Host, colour, online account, handicap, local player and team.
          read.skip(15);
          read.text();
          read.text();
        }
        if(seats.includes(0)&&seats.includes(1))karts=seats;
      }catch{/* Not a race we can read. */}
      return;
    }
    if(kind===0x0301&&karts&&message.length===7){
      const seat=karts[message[2]],seconds=message.readFloatBE(3);
      if(seat===undefined||times.has(seat)||!(seconds>=10&&seconds<Infinity))return;
      const first=!times.size,home=seconds*1000<=now()-(first?loadedAt:startedAt)+1000;
      // Nobody has really finished yet, so there is no winner to name.
      if(first&&!home)return;
      if(first)startedAt=now()-seconds*1000;
      times.set(seat,home?seconds:null);
      if(times.size<2||times.get(0)===times.get(1))return;
      done=true;
      const [a,b]=[0,1].map(i=>times.get(i)??Infinity);
      save(a<b?0:1,[times.get(0),times.get(1)]);
    }
  };
}

/** Opens the room's port once the server behind it is listening. */
export function openRace({port,inner,names,track,save,ready=()=>true,now}){
  const front=dgram.createSocket("udp4"),visitors=new Map(),read=raceObserver(track,names,save,now);
  let closed=false,timer;
  const drop=(key,visitor)=>{visitors.delete(key);try{visitor.back.close();}catch{/* Already closed. */}};
  const sweep=setInterval(()=>{
    for(const [key,v] of visitors)if(Date.now()-v.seen>IDLE)drop(key,v);
  },5_000);
  sweep.unref();
  function visit(key,from){
    if(visitors.size>=MAX_VISITORS){
      // Strangers never crowd out a racer.
      const oldest=[...visitors].filter(([,v])=>v.seat===undefined).sort((a,b)=>a[1].seen-b[1].seen)[0];
      if(!oldest)return;
      drop(...oldest);
    }
    const visitor={back:dgram.createSocket("udp4"),seat:undefined,seen:Date.now()};
    visitor.back.on("message",buf=>{
      if(closed)return;
      for(const message of visitor.seat===undefined?[]:packetMessages(buf)?.messages??[])read(message);
      front.send(buf,from.port,from.address,()=>{});
    });
    visitor.back.on("error",()=>drop(key,visitor));
    visitors.set(key,visitor);
    return visitor;
  }
  front.on("message",(buf,from)=>{
    const key=from.address+":"+from.port;
    const visitor=visitors.get(key)??visit(key,from);
    if(!visitor)return;
    if(visitor.seat===undefined){
      const packet=packetMessages(buf);
      if(!packet||packet.split)return;
      for(const message of packet.messages){
        const name=joinName(message);
        if(name===undefined)continue;
        const seat=names.indexOf(name);
        // A racer who comes back after a crash takes over from the old connection.
        const held=[...visitors].find(([,v])=>v.seat===seat);
        if(seat<0||(held&&Date.now()-held[1].seen<QUIET))return;
        if(held)drop(...held);
        visitor.seat=seat;
      }
    }
    visitor.seen=Date.now();
    visitor.back.send(buf,inner,"127.0.0.1",()=>{});
  });
  front.on("error",()=>console.warn("The race relay could not use port "+port));
  // The agent calls a room ready when its port is taken, so wait for the server.
  const open=()=>{
    if(closed)return;
    if(ready())front.bind(port);
    else timer=setTimeout(open,250);
  };
  open();
  return ()=>{
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    clearInterval(sweep);
    for(const [key,v] of [...visitors])drop(key,v);
    try{front.close();}catch{/* Never opened. */}
  };
}

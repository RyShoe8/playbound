// Hurry Curry! tells everybody in the kitchen how a shift went, but anybody in
// there can also start, end or change one. This door stands on the room's port.
// It lets the two seats in by the code in their address, starts the right
// kitchen once both are there, keeps the kitchen's settings out of their hands
// and reads the closing score.
import net from "node:net";

const LOBBY_WAIT=4000,AGAIN=9000;
const FROM_PLAYER=new Set(["join","leave","movement","interact","communicate","idle","ready","keepalive"]);
const LINES=new Set(["/start-tutorial","/end-tutorial"]);

/** One WebSocket message from a player, masked as the protocol asks. */
export function playerFrame(text){
  const body=Buffer.from(text),mask=[0x50,0x42,0x21,0x7c];
  const head=body.length<126?Buffer.from([0x81,0x80|body.length,...mask]):Buffer.from([0x81,0xfe,body.length>>8,body.length&255,...mask]);
  return Buffer.concat([head,body.map((byte,i)=>byte^mask[i%4])]);
}
/**
 * Cuts a stream into WebSocket frames. `each` gets the raw frame, and its text
 * when it is a whole text message. Throws on anything the game doesn't send.
 */
export function frames(each,max){
  let pending=Buffer.alloc(0);
  return data=>{
    pending=pending.length?Buffer.concat([pending,data]):data;
    for(;;){
      if(pending.length<2)return;
      const masked=pending[1]>=128;
      let size=pending[1]&127,at=2;
      if(size===126){if(pending.length<4)return;size=pending.readUInt16BE(2);at=4;}
      else if(size===127){if(pending.length<10)return;size=Number(pending.readBigUInt64BE(2));at=10;}
      if(size>max)throw Error("Message too long");
      const from=at+(masked?4:0);
      if(pending.length<from+size)return;
      const raw=pending.subarray(0,from+size),kind=pending[0];
      let text=null;
      if(kind===0x81){
        const body=Buffer.from(pending.subarray(from,from+size));
        if(masked)for(let i=0;i<body.length;i++)body[i]^=pending[at+i%4];
        text=body.toString("utf8");
      }else if(![0x88,0x89,0x8a].includes(kind))throw Error("Unexpected message");
      pending=pending.subarray(from+size);
      each(raw,text);
    }
  };
}
/** What the game may pass on from a player, or null. A nameless chef gets one. */
export function fromPlayer(text,name){
  const packet=JSON.parse(text);
  if(!packet||!FROM_PLAYER.has(packet.type))return null;
  if(packet.type==="communicate"){
    const line=packet.message?.text;
    if(typeof line==="string"&&line.trimStart().startsWith("/")&&!LINES.has(line.trim().split(/\s/)[0]))return null;
  }
  if(packet.type==="join"&&!String(packet.name??"").trim())packet.name=name;
  else return text;
  return JSON.stringify(packet);
}

/**
 * Follows a campaign's shift. `send` passes one message to the server as that
 * seat and `save` gets a shift that earned a star. `extra` is only for tests.
 */
export function curryShift({map,send,save,extra={},now=Date.now,later=setTimeout}){
  const seats=[0,1].map(()=>({chef:null,kitchen:null,served:null,grabs:0,dashes:0,fast:false}));
  let began=0,done=false,waiting=false;
  function open(wait){
    if(done||waiting)return;
    waiting=true;
    later(()=>{
      waiting=false;
      if(done||!seats.every(seat=>seat.chef!==null&&seat.kitchen==="lobby"))return;
      send(0,{type:"initiate_vote",player:seats[0].chef,subject:{action:"start_game",config:{map,hand_count:null,timer:null,bots:[],...extra}}});
      // Asks again if the vote got lost.
      open(AGAIN);
    },wait);
  }
  function fresh(seat){Object.assign(seat,{served:null,grabs:0,dashes:0,fast:false});}
  return {
    gone(i){Object.assign(seats[i],{chef:null,kitchen:null});fresh(seats[i]);},
    player(i,packet){
      const seat=seats[i];
      // The game sends where a hand goes down and then an empty one for letting go.
      if(packet.type==="interact"&&packet.target)seat.grabs++;
      if(packet.type==="movement"){if(packet.boost&&!seat.fast)seat.dashes++;seat.fast=!!packet.boost;}
    },
    server(i,packet){
      const seat=seats[i];
      if(packet.type==="joined"){seat.chef=packet.id;open(LOBBY_WAIT);}
      else if(packet.type==="remove_player"&&packet.id===seat.chef&&!packet.transfer)seat.chef=null;
      else if(packet.type==="game_data"){
        seat.kitchen=packet.is_lobby?"lobby":packet.metadata?.name;
        // One cook can be back in the lobby before the other hears the score,
        // so a shift is only forgotten when the next one opens.
        if(seat.kitchen==="lobby")open(seat.served?AGAIN:LOBBY_WAIT);
        else fresh(seat);
      }
      else if(packet.type==="menu"&&packet.menu==="announce_start"){began=now();}
      else if(packet.type==="menu"&&packet.menu==="score"&&!done){
        // Both have to be at work when the kitchen closes.
        if(seat.kitchen!==map||seat.chef===null||!began)return;
        seat.served=packet.data;
        const score=seat.served;
        if(!seats.every(s=>s.served&&s.served.points===score.points&&s.served.demands_completed===score.demands_completed))return;
        if(!(score.stars>=1)||!(score.players>=2))return;
        done=true;
        save(Math.max(1,Math.ceil((now()-began)/1000)),seats.map(s=>[score.demands_completed,s.grabs,s.dashes]));
      }
    },
  };
}

/** The room's public port. Runs until the returned function is called. */
export function openCurry({port,inner,map,seats,save,extra}){
  const held=[null,null],open=new Set();
  const shift=curryShift({map,save,extra,send:(i,packet)=>held[i]?.back.write(playerFrame(JSON.stringify(packet)))});
  const door=net.createServer(front=>{
    if(open.size>=16)return front.destroy();
    open.add(front);
    let seat=-1,back=null,beat=null,heard=Date.now(),greeting=Buffer.alloc(0);
    const end=()=>{
      open.delete(front);clearInterval(beat);front.destroy();back?.destroy();
      if(seat>=0&&held[seat]?.front===front){held[seat]=null;shift.gone(seat);}
    };
    const pass=(socket,data)=>{
      // A stalled reader must not fill this machine's memory.
      if(!socket.write(data)&&socket.writableLength>8<<20)end();
    };
    const safe=read=>data=>{try{read(data);}catch{end();}};
    front.on("error",end);front.on("close",end);
    const timeout=setTimeout(()=>{if(seat<0)end();},15_000);
    timeout.unref();
    const play=frames((raw,text)=>{
      heard=Date.now();
      if(text===null)return pass(back,raw);
      const kept=fromPlayer(text,"Chef "+(seat+1));
      if(kept===null)return;
      shift.player(seat,JSON.parse(kept));
      pass(back,playerFrame(kept));
    },60_000);
    const greet=data=>{
      greeting=Buffer.concat([greeting,data]);
      const at=greeting.indexOf("\r\n\r\n");
      if(at<0){if(greeting.length>8192)end();return;}
      const [first,...lines]=greeting.subarray(0,at).toString("latin1").split("\r\n");
      const rest=greeting.subarray(at+4),code=/^GET \/([a-f0-9]{12})\/? HTTP\/1\.1$/.exec(first)?.[1];
      const found=seats.indexOf(code);
      if(found<0){front.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");return;}
      // Somebody who comes back takes over from their old connection.
      const old=held[found];
      held[found]=null;
      if(old){shift.gone(found);old.front.destroy();old.back.destroy();}
      seat=found;
      back=net.connect({port:inner,host:"127.0.0.1"});
      held[seat]={front,back};
      back.on("error",end);back.on("close",end);
      // Nothing may hide what passes through.
      back.write(["GET / HTTP/1.1",...lines.filter(line=>!/^sec-websocket-extensions:/i.test(line)),"",""].join("\r\n"));
      // The server drops anybody it hasn't heard from in ten seconds, and a
      // first start can take longer than that while the game prepares its graphics.
      beat=setInterval(()=>{
        if(Date.now()-heard>60_000)return end();
        if(talking)back.write(playerFrame('{"type":"keepalive"}'));
      },4000);
      beat.unref();
      let hello=Buffer.alloc(0),talking=false;
      const listen=frames((raw,text)=>{pass(front,raw);if(text!==null)shift.server(seat,JSON.parse(text));},8<<20);
      back.on("data",safe(data=>{
        if(talking)return listen(data);
        hello=Buffer.concat([hello,data]);
        const end=hello.indexOf("\r\n\r\n");
        if(end<0)return;
        talking=true;
        pass(front,hello.subarray(0,end+4));
        listen(hello.subarray(end+4));
      }));
      front.removeListener("data",first_);
      front.on("data",safe(play));
      if(rest.length)safe(play)(rest);
    };
    const first_=safe(greet);
    front.on("data",first_);
  });
  door.on("error",()=>console.warn("The Hurry Curry room could not use port "+port));
  door.listen(port);
  return ()=>{door.close();for(const socket of open)socket.destroy();for(const one of held)one?.back.destroy();};
}

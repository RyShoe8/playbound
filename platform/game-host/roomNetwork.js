import { factoryReady } from "./customerRuntime.js";
import net from "node:net";
import fs from "node:fs";

const socketPath="/run/playbound-network/control.sock";
export function requestNetwork(request) {
  return new Promise((resolve,reject)=>{
    const client=net.createConnection(socketPath);
    let data="";
    client.setTimeout(10000,()=>client.destroy(new Error("Network supervisor timed out")));
    client.setEncoding("utf8");
    client.once("connect",()=>client.write(JSON.stringify(request)+"\n"));
    client.on("data",chunk=>{
      data+=chunk;
      if(data.length>524288)client.destroy(new Error("Unexpected network snapshot"));
    });
    client.on("error",reject);
    client.on("end",()=>{
      try {
        const out=JSON.parse(data);
        if(!out.ok)throw Error(out.error||"Network lease rejected");
        resolve(out);
      } catch(e){reject(e);}
    });
  });
}

export const networkKey = room=>room.communityServerId || room.roomId;
export function createNetwork(rooms,send=requestNetwork,enabled=fs.existsSync("/etc/playbound-network/enabled")) {
  let tail=Promise.resolve(),snapshot=null;
  const ready=new Set();
  function sync(action="sync",key,actor) {
    if(!enabled)return Promise.resolve(null);
    const next=tail.then(async()=>{
      const rows=[...rooms.values()].filter(r=>ready.has(r.roomId)).map(r=>({
        ...(r.editionSlug?{edition:r.editionSlug}:{}),
        ...(r.population?.at>Date.now()-90000?{players:r.population.count}:{}),
        key:networkKey(r),game:r.gameSlug,port:r.port,pid:r.pid,identity:r.processIdentity,
        kind:r.customerOwned?"customer":r.communityServerId?"community":"party",
      }));
      snapshot=await send({action,key,...(actor?{actor}:{}),rooms:rows});
      return snapshot;
    });
    tail=next.catch(e=>{console.error("[room-network]",e.message);});
    return next;
  }
  return {
    sync,enabled,
    async status(input={action:"status"}){return enabled?send(input):{ok:false,error:"NOT_ENROLLED"};},
    state(room){
      if(!enabled)return "unmanaged";
      if(!snapshot || snapshot.expires*1000<=Date.now())return "unknown";
      return snapshot.rooms.find(r=>r.key===networkKey(room))?.state||"pending";
    },
    async open(room){
      if(!enabled)return;
      if(room.gameSlug==="satisfactory" && !await factoryReady(room)) throw Error("Factory administrator login not confirmed");
      if(rooms.get(room.roomId)!==room)throw Error("Room stopped");
      ready.add(room.roomId);
      const reply=await sync();
      if(!ready.has(room.roomId)||!["open","relay"].includes(reply.rooms.find(r=>r.key===networkKey(room))?.state))
        throw Error("Networking could not be activated. Check the server's network status.");
    },
    close(room){
      return ready.delete(room.roomId)?sync().catch(()=>null):Promise.resolve(null);
    },
    restart(room,child) {
      if(!enabled)return;
      const retry=async()=>{
        if(rooms.get(room.roomId)!==room || room.child!==child || child.exitCode!=null)return;
        try {await this.open(room);}
        catch {setTimeout(retry,5000).unref();}
      };
      setTimeout(retry,1500).unref();
    },
    recover(){
      for(const room of rooms.values()){
        if(room.gameSlug==="satisfactory") void this.open(room).catch(()=>{});
        else ready.add(room.roomId);
      }
      void sync().catch(()=>{});
      if(enabled)setInterval(()=>void sync().catch(()=>{}),60000).unref();
    }
  };
}

import type { Build } from "./access";

/** Game-side transport. The caller provides a one-use launch grant, never the
 * launcher bearer. Keep offline play available if connecting fails. */
export async function connectGame(origin:string, build:Build, launchGrant:string, transport=fetch) {
  const base = new URL(origin);
  if (base.protocol!=="https:" && !(base.protocol==="http:" && ["localhost","127.0.0.1"].includes(base.hostname))) {
    throw Error("INVALID_ORIGIN");
  }
  const {game,...query} = build;
  const games = "games/"+encodeURIComponent(game);
  const params = "?"+new URLSearchParams(query);
  let access = "";
  async function call<T>(method:string,path:string,body?:unknown,key?:string):Promise<T> {
    const response = await transport(base.origin+"/api/v1/"+path,{
      method,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000),
      headers:{
        ...(body!==undefined?{"Content-Type":"application/json"}:{}),
        ...(access?{Authorization:"Bearer "+access}:{}),
        ...(key?{"Idempotency-Key":key}:{}),
      },
      body:body===undefined?undefined:JSON.stringify(body),
    });
    if (!response.ok) {
      const error = await response.json().catch(()=>null);
      throw new Error(/^[A-Z_]+$/.test(error?.code || "") ? error.code : "UNAVAILABLE");
    }
    return response.status===204 ? undefined as T : response.json();
  }
  const grant=await call<{accessToken:string;expiresAt:string}>("POST","auth/exchange",{build,launchGrant});
  access=grant.accessToken;
  type Room = {id:string;title:string;build:Build;capacity:number;occupied:number;held:number;
    phase:string;revision:number;joinRevision:number;expiresAt:string};
  type Handoff = {attemptId:string;status:string;holdUntil?:string;expiresAt:string};
  type Receipt = {revision:number};
  return {
    expiresAt:grant.expiresAt,
    disconnect(){access="";},
    capabilities:()=>call<{supported:string[];maxPlayers:number;reason?:string}>("GET",games+"/capabilities"+params),
    browse:()=>call<{items:Room[]}>("GET",games+"/rooms"+params),
    create:(title:string,capacity:number,key:string)=>call<Room>("POST",games+"/rooms",
      {build,title,capacity,hosting:"peer",visibility:"public"},key),
    room(id:string) {
      const path="rooms/"+encodeURIComponent(id);
      return {
        snapshot:()=>call<Room>("GET",path),
        preview:()=>call<{action:string;roomRevision:number;reason?:string}>("POST",path+"/preview",{build}),
        join:(roomRevision:number,key:string)=>call<Handoff>("POST",path+"/join",{context:{build},roomRevision},key),
        recover:()=>call<Handoff>("GET",path+"/handoff"),
        arrive:(attempt:string,revision:number,key:string)=>call<Receipt>("POST",path+"/arrivals/"+encodeURIComponent(attempt),{revision},key),
        ready:(ready:boolean)=>call<Receipt>("PUT",path+"/ready",{ready}),
        heartbeat:(revision:number,phase:"waiting"|"running")=>call<Room>("PUT",path+"/heartbeat",{revision,phase}),
        roster:()=>call<{revision:number;members:{memberId:string;role:string;displayName:string;state:string}[]}>("GET",path+"/members"),
        signal:(toMember:string,kind:"offer"|"answer"|"candidate",payload:string,key:string)=>
          call<void>("POST",path+"/signal",{toMember,kind,payload},key),
        inbox:(cursor="0")=>call<{cursor:string;items:{id:string;senderMember:string;kind:string;payload:string}[]}>(
          "GET",path+"/signal?cursor="+encodeURIComponent(cursor)),
        leave:()=>call<void>("DELETE",path+"/members/me"),
        close:()=>call<void>("DELETE",path),
      };
    },
  };
}

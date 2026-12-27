import { randomUUID } from "node:crypto";
import mongoose, { Schema, model, models, type ClientSession } from "mongoose";
import { actorFromGrant, buildKey, digest, RoomError, type Actor } from "./access";
import { createPair } from "./rooms";

type Ticket = {
  _id:string; player:string; key:string; pool:string; active?:string; credential:string;
  state:"searching"|"offered"|"matched"|"cancelled"; accepted:boolean; revision:number;
  offerId?:string; roomId?:string; expiresAt:Date; purgeAt:Date; createdAt:Date;
};
const schema=new Schema({
  _id:String,player:String,key:String,pool:String,active:String,credential:String,state:String,
  decisions:Number,accepted:Boolean,revision:Number,offerId:String,roomId:String,expiresAt:Date,
  purgeAt:{type:Date,expires:0},createdAt:Date,
},{versionKey:false});
schema.index({active:1},{unique:true,sparse:true});
schema.index({pool:1,state:1,createdAt:1});
schema.index({offerId:1,player:1});
const Tickets=models.NativeTicket || model("NativeTicket",schema);
const lifetime=30000;
const retention=300000;
const expires=()=>new Date(Date.now()+lifetime);
const purge=()=>new Date(Date.now()+lifetime+retention);
const owned=(actor:Actor)=>({player:actor.id,key:buildKey(actor.build)});
const unavailable=()=>new RoomError("EXPIRED",410);

function view(ticket:Ticket) {
  const expired=ticket.expiresAt.getTime()<=Date.now();
  return {ticketId:ticket._id,revision:ticket.revision,expiresAt:ticket.expiresAt.toISOString(),
    state:expired?"expired":ticket.state,
    ...(!expired && ticket.state==="offered"?{offerId:ticket.offerId}:{}),
    ...(!expired && ticket.state==="matched"?{roomId:ticket.roomId}:{})};
}

function offer(ticket:Ticket,actor:Actor) {
  return {offerId:ticket.offerId!,source:"queue",build:actor.build,
    revision:ticket.revision,expiresAt:ticket.expiresAt.toISOString(),
    state:ticket.state==="cancelled"?"declined":ticket.state==="matched"?"ready":ticket.accepted?"accepted":"pending",
    ...(ticket.state==="matched"?{roomId:ticket.roomId}:{})};
}

async function transaction<T>(work:(session:ClientSession)=>Promise<T>) {
  await Tickets.init();
  return mongoose.connection.transaction(work,{readPreference:"primary",writeConcern:{w:"majority"}});
}

async function match(ticket:Ticket,actor:Actor,session:ClientSession) {
  const peer=await Tickets.findOne({pool:ticket.pool,state:"searching",expiresAt:{$gt:new Date()},
    player:{$nin:[actor.id,...(actor.blocked || [])]}})
    .sort({createdAt:1,_id:1}).session(session).lean<Ticket>();
  if (!peer) return view(ticket);
  const offerId=randomUUID();
  const expiresAt=new Date(Math.min(peer.expiresAt.getTime(),ticket.expiresAt.getTime()));
  const pair=await Tickets.updateMany({_id:{$in:[ticket._id,peer._id]},state:"searching",
    expiresAt:{$gt:new Date()}},{$set:{state:"offered",offerId,expiresAt},$inc:{revision:1}},{session});
  if (pair.matchedCount!==2) throw unavailable();
  return view({...ticket,state:"offered",offerId,expiresAt,revision:ticket.revision+1});
}

export async function enqueue(actor:Actor,playlist:string,region:string,request:string) {
  if (actor.grouped) throw new RoomError("PARTY_REQUIRED");
  if (!actor.credential) throw new RoomError("AUTH_REQUIRED",401);
  const key=buildKey(actor.build);
  const pool=digest(JSON.stringify([key,playlist,region]));
  const active=digest(JSON.stringify([actor.id,actor.build.game]));
  const _id=digest(JSON.stringify([key,actor.id,request]));
  const credential=actor.credential;
  try {
    return await transaction(async session=>{
      const prior=await Tickets.findById(_id).session(session).lean<Ticket>();
      if (prior) {
        if (prior.pool!==pool) throw new RoomError("CONFLICT");
        return view(prior);
      }
      await Tickets.updateOne({active,expiresAt:{$lte:new Date()}},{$unset:{active:1}},{session});
      const ticket:Ticket={_id,...owned(actor),pool,active,credential,revision:1,state:"searching",
        accepted:false,createdAt:new Date(),expiresAt:expires(),purgeAt:purge()};
      await Tickets.create([ticket],{session});
      return match(ticket,actor,session);
    });
  } catch (error) {
    if ((error as {code?:number}).code!==11000) throw error;
    const winner=await Tickets.findById(_id).lean<Ticket>();
    if (winner?.pool===pool) return view(winner);
    throw new RoomError("CONFLICT");
  }
}

export async function pollTicket(actor:Actor,id:string,renew=false) {
  const filter={_id:id,...owned(actor)};
  if (!renew) {
    const ticket=await Tickets.findOne(filter).lean<Ticket>();
    if (!ticket) throw new RoomError("NOT_FOUND",404);
    return view(ticket);
  }
  if (actor.grouped) throw new RoomError("PARTY_REQUIRED");
  return transaction(async session=>{
    const ticket=await Tickets.findOne({...filter,expiresAt:{$gt:new Date()}}).session(session).lean<Ticket>();
    if (!ticket || ticket.state==="cancelled") throw unavailable();
    // Heartbeats never extend an invitation, confirmation deadline or room lease.
    if (ticket.state!=="searching") return view(ticket);
    ticket.expiresAt=expires();
    const write=await Tickets.updateOne({...filter,expiresAt:{$gt:new Date()}},
      {$set:{expiresAt:ticket.expiresAt,purgeAt:purge(),credential:actor.credential}},{session});
    if (!write.matchedCount) throw unavailable();
    return match(ticket,actor,session);
  });
}

async function cancel(ticket:Ticket,session:ClientSession) {
  if (ticket.state==="matched") throw new RoomError("CONFLICT");
  await Tickets.updateMany({...(ticket.offerId?{offerId:ticket.offerId}:{_id:ticket._id}),
    state:{$in:["searching","offered"]}},
    {$set:{state:"cancelled"},$unset:{active:1,credential:1},$inc:{revision:1}},{session});
}

export async function cancelTicket(actor:Actor,id:string) {
  await transaction(async session=>{
    const ticket=await Tickets.findOne({_id:id,...owned(actor)}).session(session).lean<Ticket>();
    if (!ticket) throw new RoomError("NOT_FOUND",404);
    await cancel(ticket,session);
  });
}

export async function pendingMatches(actor:Actor) {
  if (actor.grouped) return [];
  const ticket=await Tickets.findOne({...owned(actor),state:"offered",expiresAt:{$gt:new Date()}}).lean<Ticket>();
  return ticket ? [offer(ticket,actor)] : [];
}

export async function respondMatch(actor:Actor,id:string,choice:"accept"|"decline",revision:number) {
  if (actor.grouped && choice==="accept") throw new RoomError("PARTY_REQUIRED");
  return transaction(async session=>{
    const tickets=await Tickets.find({offerId:id,key:buildKey(actor.build)}).sort({createdAt:1,_id:1}).session(session).lean<Ticket[]>();
    const mine=tickets.find(t=>t.player===actor.id);
    if (!mine || tickets.length!==2) throw new RoomError("NOT_FOUND",404);
    if (tickets.some(t=>t.expiresAt.getTime()<=Date.now())) throw unavailable();
    if (mine.state==="cancelled" && choice==="decline" || mine.accepted && choice==="accept" && mine.state!=="cancelled") return offer(mine,actor);
    if (mine.state!=="offered" || mine.revision!==revision) throw new RoomError("STALE");
    if (choice==="decline") {
      await cancel(mine,session);
      return offer({...mine,state:"cancelled",revision:revision+1},actor);
    }
    // Both responses write both tickets. Concurrent accepts conflict and retry
    // against the committed decision instead of each observing an unready peer.
    const peer=tickets.find(t=>t.player!==actor.id)!;
    let roomId:string|undefined;
    if (peer.accepted) {
      const actors:Actor[]=[];
      for (const t of tickets) {
        const player=await actorFromGrant(t.player===actor.id ? actor.credential! : t.credential);
        if (player.id!==t.player || buildKey(player.build)!==t.key) throw new RoomError("FORBIDDEN",403);
        actors.push(player);
      }
      roomId=await createPair(actors,id,session);
    }
    const valid={offerId:id,state:"offered",expiresAt:{$gt:new Date()}};
    if (roomId) {
      const expiresAt=expires();
      const result=await Tickets.updateMany(valid,{$set:{state:"matched",accepted:true,roomId,expiresAt},
        $unset:{active:1,credential:1},$inc:{revision:1}},{session});
      if (result.matchedCount!==2) throw unavailable();
      return offer({...mine,accepted:true,state:"matched",roomId,expiresAt,revision:revision+1},actor);
    }
    const lock=await Tickets.updateMany(valid,{$inc:{decisions:1}},{session});
    if (lock.matchedCount!==2) throw unavailable();
    await Tickets.updateOne({_id:mine._id},{$set:{accepted:true,credential:actor.credential},$inc:{revision:1}},{session});
    return offer({...mine,accepted:true,revision:revision+1},actor);
  });
}

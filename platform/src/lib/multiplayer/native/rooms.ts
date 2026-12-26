import { randomUUID } from "node:crypto";
import { Schema, model, models } from "mongoose";
import { buildKey, digest, RoomError, type Actor, type Build } from "./access";

type Seat = {
  user:string; memberId:string; displayName:string; role:"host"|"member";
  attemptId:string; holdUntil:number | null; ready:boolean;
};
type Message = { request:string; id:string; senderMember:string; toMember:string; kind:string; payload:string; expiresAt:string };
type Room = {
  _id:string; key:string; build:Build; title:string; capacity:number;
  phase:"waiting"|"running"|"closed"; revision:number; joinRevision:number;
  seats:Seat[]; attempts:string[]; signals:Message[]; sequence:number;
  expiresAt:Date; createdAt:Date; changedAt:Date;
};
const schema = new Schema({
  _id:String, key:String, build:Schema.Types.Mixed, title:String, capacity:Number, phase:String,
  revision:Number, joinRevision:Number, sequence:Number, seats:[Schema.Types.Mixed],
  attempts:[String], signals:[Schema.Types.Mixed], createdAt:Date, changedAt:Date,
  expiresAt:{type:Date, expires:0},
}, {versionKey:false});
schema.index({key:1, phase:1, expiresAt:1});
const Rooms = models.NativeRoom || model("NativeRoom",schema);
const lease = 60000;
const hold = 30000;
const alive = (actor:Actor) => ({key:buildKey(actor.build),phase:{$ne:"closed"},expiresAt:{$gt:new Date()}});
const seat = (actor:Actor, host:boolean, attemptId:string):Seat => ({
  user:actor.id, memberId:randomUUID(), displayName:actor.name, role:host?"host":"member",
  attemptId, holdUntil:host?null:Date.now()+hold, ready:false,
});
const present = (r:Room) => r.seats.filter(s => !s.holdUntil);
const liveSeats = (r:Room) => r.seats.filter(s => !s.holdUntil || s.holdUntil>Date.now());
const expired = (r:Room) => new RoomError(r.phase==="closed"?"NOT_FOUND":"EXPIRED",404);
const member = (r:Room,actor:Actor) => {
  const entry = present(r).find(s => s.user===actor.id);
  if (!entry) throw new RoomError("FORBIDDEN",403);
  return entry;
};
function snapshot(r:Room) {
  const active = present(r);
  const held = liveSeats(r).length - active.length;
  return {id:r._id, revision:r.revision, joinRevision:r.joinRevision, build:r.build, title:r.title,
    phase:r.phase, visibility:"public", origin:"native", kind:"lobby", capacity:r.capacity,
    occupied:active.length, held, ready:active.filter(s=>s.ready).length,
    observedAt:r.changedAt.toISOString(),expiresAt:r.expiresAt.toISOString(),
    listingStatus:"fresh",availability:"authoritative",actions:["preview"]};
}

export async function createRoom(actor:Actor, title:string, capacity:number, request:string) {
  if (actor.grouped) throw new RoomError("PARTY_REQUIRED");
  if (!Number.isInteger(capacity) || capacity<2 || capacity>actor.maxPlayers) throw new RoomError("INVALID_REQUEST",400);
  const key = buildKey(actor.build);
  const _id = digest(JSON.stringify([key,actor.id,request]));
  const data:Room = {_id,key,title,capacity,build:actor.build,phase:"waiting",revision:1,joinRevision:1,
    seats:[seat(actor,true,randomUUID())],attempts:[],signals:[],sequence:0,
    createdAt:new Date(),changedAt:new Date(),expiresAt:new Date(Date.now()+lease)};
  const room = await Rooms.findOneAndUpdate({_id},{$setOnInsert:data},{upsert:true,returnDocument:"after"}).lean<Room>();
  if (!room || room.title!==title || room.capacity!==capacity) throw new RoomError("CONFLICT");
  if (room.phase==="closed" || room.expiresAt.getTime()<=Date.now()) throw expired(room);
  return snapshot(room);
}

async function load(id:string, actor:Actor) {
  const room = await Rooms.findOne({_id:id,...alive(actor)}).lean<Room>();
  if (!room) throw new RoomError("NOT_FOUND",404);
  return room;
}

// Compare both lease and revision at commit. A retry reads all facts again.
// Capacity and idempotency are owned by this single document, never host telemetry.
async function change<T>(id:string, actor:Actor, apply:(r:Room)=>T, admission=false) {
  for (let retry=0; retry<12; retry++) {
    const r = await load(id,actor);
    const revision = r.revision;
    r.seats = liveSeats(r);
    const result = apply(r);
    r.revision++;
    if (admission) r.joinRevision++;
    r.changedAt = new Date();
    const write = await Rooms.replaceOne({_id:id,revision,...alive(actor)},r);
    if (write.matchedCount) return {room:r,result};
  }
  throw new RoomError("CONFLICT");
}

export async function discover(actor:Actor) {
  const rooms = await Rooms.find(alive(actor)).sort({_id:1}).limit(100).lean<Room[]>();
  return {items:rooms.map(snapshot)};
}
export async function getRoom(id:string, actor:Actor) {
  return snapshot(await load(id,actor));
}
function decision(r:Room, actors:Actor[]) {
  const seats = liveSeats(r);
  const grouped = actors.some(a=>a.grouped);
  const reason = grouped ? "PARTY_REQUIRED" :
    actors.some(a=>buildKey(a.build)!==r.key) ? "INCOMPATIBLE" :
    r.phase!=="waiting" ? "NOT_READY" :
    actors.some(a=>seats.some(s=>s.user===a.id)) ? "CONFLICT" :
    seats.length+actors.length>r.capacity ? "FULL" : null;
  return {action:grouped?"openParty":reason?"unavailable":"join",seatsNeeded:actors.length,
    roomRevision:r.joinRevision,commit:reason?"none":"allOrNone",...(reason?{reason}:{})};
}
export async function preview(id:string,actor:Actor) {
  return decision(await load(id,actor),[actor]);
}

// Only the server can supply actors. The public pilot accepts one authenticated
// player until a Party selection and entitlement bridge supplies a verified roster.
export async function reserve(id:string,actors:Actor[],revision:number,request:string) {
  if (!actors.length || new Set(actors.map(a=>a.id)).size!==actors.length) throw new RoomError("INVALID_REQUEST",400);
  const attemptId = digest(JSON.stringify([id,actors.map(a=>a.id),request]));
  const {room} = await change(id,actors[0],r=>{
    if (r.attempts.includes(attemptId)) {
      if (r.seats.filter(s=>s.attemptId===attemptId).length!==actors.length) throw new RoomError("EXPIRED");
      return;
    }
    if (r.joinRevision!==revision) throw new RoomError("STALE");
    const {reason} = decision(r,actors);
    if (reason) throw new RoomError(reason);
    if (r.attempts.length>=512) throw new RoomError("RATE_LIMIT",429);
    r.attempts.push(attemptId);
    r.seats.push(...actors.map(a=>seat(a,false,attemptId)));
    r.joinRevision++;
  });
  return handoff(room,actors[0]);
}

function handoff(r:Room,actor:Actor) {
  const mine = liveSeats(r).find(s=>s.user===actor.id);
  if (!mine) throw new RoomError("EXPIRED");
  return {roomId:r._id,attemptId:mine.attemptId,mode:"sdk",status:mine.holdUntil?"held":"connected",
    expiresAt:r.expiresAt.toISOString(),...(mine.holdUntil?{holdUntil:new Date(mine.holdUntil).toISOString()}:{})};
}
export async function recover(id:string,actor:Actor) {
  return handoff(await load(id,actor),actor);
}
export async function arrive(id:string,actor:Actor,attempt:string) {
  if (actor.grouped) throw new RoomError("PARTY_REQUIRED");
  const {room} = await change(id,actor,r=>{
    const mine = r.seats.find(s=>s.user===actor.id && s.attemptId===attempt);
    if (!mine) throw new RoomError("EXPIRED");
    mine.holdUntil = null;
  });
  return {revision:room.revision};
}
export async function ready(id:string,actor:Actor,value:boolean) {
  const {room} = await change(id,actor,r=>{ member(r,actor).ready=value; });
  return {revision:room.revision};
}
export async function leave(id:string,actor:Actor,close=false) {
  await change(id,actor,r=>{
    const mine = r.seats.find(s=>s.user===actor.id);
    if (!mine || (close && mine.role!=="host")) throw new RoomError("FORBIDDEN",403);
    if (mine.role==="host") {
      r.phase="closed";
      r.seats=[];
      r.signals=[];
    } else {
      r.seats=r.seats.filter(s=>s!==mine);
      r.signals=r.signals.filter(s=>s.toMember!==mine.memberId && s.senderMember!==mine.memberId);
    }
  },true);
}
export async function heartbeat(id:string,actor:Actor,phase:"waiting"|"running") {
  const {room} = await change(id,actor,r=>{
    if (member(r,actor).role!=="host") throw new RoomError("FORBIDDEN",403);
    if (phase!==r.phase) {
      if (phase!=="running" || r.seats.some(s=>s.holdUntil || (s.role!=="host" && !s.ready))) throw new RoomError("NOT_READY");
      r.phase=phase;
      r.joinRevision++;
    }
    r.expiresAt=new Date(Date.now()+lease);
  });
  return snapshot(room);
}

export async function roster(id:string,actor:Actor) {
  const room = await load(id,actor);
  member(room,actor);
  return { revision:room.revision, members:present(room).map(s=>({
    memberId:s.memberId,displayName:s.displayName,role:s.role,
    state:room.phase==="running"?"playing":s.ready?"ready":"present",
  })) };
}
export async function sendSignal(id:string,actor:Actor,input:Pick<Message,"toMember"|"kind"|"payload">,key:string) {
  await change(id,actor,r=>{
    const senderMember = member(r,actor).memberId;
    if (senderMember===input.toMember || !present(r).some(s=>s.memberId===input.toMember)) throw new RoomError("FORBIDDEN",403);
    const request = digest(senderMember + key);
    const previous = r.signals.find(m=>m.request===request);
    if (previous) {
      if (previous.toMember!==input.toMember || previous.kind!==input.kind || previous.payload!==input.payload) throw new RoomError("CONFLICT");
      return;
    }
    r.signals=r.signals.filter(m=>Date.parse(m.expiresAt)>Date.now());
    if (r.signals.length>=128) throw new RoomError("RATE_LIMIT",429);
    r.signals.push({...input,request,senderMember,id:String(++r.sequence),expiresAt:new Date(Date.now()+30000).toISOString()});
  });
}
export async function inbox(id:string,actor:Actor,after:number) {
  const r = await load(id,actor);
  const me = member(r,actor).memberId;
  const items = r.signals.filter(m=>m.toMember===me && Number(m.id)>after && Date.parse(m.expiresAt)>Date.now())
    .map(({id,senderMember,kind,payload,expiresAt})=>({id,senderMember,kind,payload,expiresAt}));
  return {items,cursor:String(r.sequence)};
}

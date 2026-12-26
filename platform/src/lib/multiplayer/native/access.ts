import { createHash, randomBytes } from "node:crypto";
import { Schema, model, models } from "mongoose";
import { z } from "zod";
import { hashLauncherToken, LAUNCHER_TOKEN_TTL_MS, userFromLauncherBearer } from "@/lib/library";
import LauncherCredential from "@/lib/models/LauncherCredential";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import Party from "@/lib/models/Party";
import { canEnterGame } from "@/lib/multiPass/access";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import dbConnect from "@/lib/db";

const identifier = z.string().min(1).max(150).regex(/^[A-Za-z0-9._+-]+$/);
export const buildSchema = z.object({
  game: identifier, edition: identifier, version: identifier,
  protocol: identifier, platform: identifier, contentDigest: identifier,
}).strict();
export type Build = z.infer<typeof buildSchema>;
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const buildKey = (input: Build) => digest(JSON.stringify(buildSchema.parse(input)));
export class RoomError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}

const pilot = z.object({build:buildSchema, maxPlayers:z.number().int().min(2).max(64),
  users:z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(100)}).strict();

// Deliberately no default registration or wildcard. Config and account revocation
// are checked again on every request, including reads and grant exchange.
export function registration(build: Build, userId: string) {
  const parsed = z.array(pilot).safeParse(JSON.parse(process.env.PLAYBOUND_NATIVE_PILOTS || "[]"));
  const entry = parsed.success && parsed.data.find(p =>
    buildKey(p.build) === buildKey(build) && p.users.includes(userId));
  if (!entry) throw new RoomError("FORBIDDEN",403);
  return entry;
}

const grantSchema = new Schema({
  _id: String, userId: String, parent: String, build: Schema.Types.Mixed,
  purpose: String, expiresAt: {type:Date, expires:0},
}, {versionKey:false});
const Grant = models.NativeGameGrant || model("NativeGameGrant",grantSchema);
type Credential = { userId:string; parent:string; build:Build; expiresAt:Date };
const ttl = 15 * 60_000;
const secret = () => randomBytes(32).toString("base64url");

async function limit(key: string, max: number) {
  if (!(await checkRateLimit("native:" + key,{max,windowMs:60000})).ok) {
    throw new RoomError("RATE_LIMIT",429);
  }
}

export async function launchGrant(req: Request, build: Build) {
  const user = await userFromLauncherBearer(req,{launcherOnly:true});
  if (!user) throw new RoomError("AUTH_REQUIRED",401);
  const userId = String(user._id);
  registration(build,userId);
  await limit("launch:"+userId,12);
  const bearer = req.headers.get("authorization")!.replace(/^Bearer\s+/i,"").trim();
  const parent = hashLauncherToken(bearer);
  const data = {userId,build,parent,expiresAt:new Date(Date.now()+60_000)};
  await authorize(data);
  const launchGrant = secret();
  await Grant.create({...data, _id:digest(launchGrant),purpose:"launch"});
  return {launchGrant, expiresAt:data.expiresAt.toISOString()};
}

async function authorize(data: Credential) {
  const entry = registration(data.build,data.userId);
  const parent = await LauncherCredential.exists({
    tokenHash:data.parent, userId:data.userId, revokedAt:null, client:null,
    createdAt:{ $gt:new Date(Date.now()-LAUNCHER_TOKEN_TTL_MS) },
  });
  const user = parent && await User.findOne({_id:data.userId,disabled:{$ne:true}}).select("username").lean<{username:string}>();
  if (!user) throw new RoomError("AUTH_REQUIRED",401);
  if (!await canEnterGame(data.build.game,data.userId)) throw new RoomError("ENTITLEMENT",403);
  return { id:data.userId, name:user.username || "Player", build:data.build, maxPlayers:entry.maxPlayers };
}

export async function exchange(launchGrant: string, build: Build) {
  await dbConnect();
  const grant = await Grant.findOneAndDelete({
    _id:digest(launchGrant), purpose:"launch", expiresAt:{$gt:new Date()}, build,
  }).lean<Credential>();
  if (!grant) throw new RoomError("AUTH_REQUIRED",401);
  await authorize(grant);
  const accessToken = secret();
  const expiresAt = new Date(Date.now()+ttl);
  await Grant.create({_id:digest(accessToken),userId:grant.userId,parent:grant.parent,build,purpose:"play",expiresAt});
  return {accessToken,expiresAt:expiresAt.toISOString(),game:build.game,scopes:["rooms","roster","signal"]};
}

export type Actor = {
  id:string; name:string; build:Build; maxPlayers:number; grouped:boolean;
  credential?:string; blocked?:Set<string>;
};

export async function blockedPlayers(userId:string) {
  const rows = await Friend.find({status:"blocked",$or:[{requesterId:userId},{recipientId:userId}]})
    .select("requesterId recipientId").lean();
  return new Set(rows.map(row=>String(row.requesterId)===userId ? String(row.recipientId) : String(row.requesterId)));
}

export async function nativeActor(req: Request) {
  const token = /^Bearer ([\w-]{43})$/i.exec(req.headers.get("authorization") || "")?.[1];
  if (!token) throw new RoomError("AUTH_REQUIRED",401);
  const actor=await actorFromGrant(digest(token));
  await limit("requests:"+actor.id,180);
  return actor;
}

export async function actorFromGrant(credential:string): Promise<Actor> {
  await dbConnect();
  const grant = await Grant.findOne({_id:credential,purpose:"play",expiresAt:{$gt:new Date()}}).lean<Credential>();
  if (!grant) throw new RoomError("AUTH_REQUIRED",401);
  const actor = await authorize(grant);
  const grouped = Boolean(await Party.exists({"members.userId":actor.id,
    status:{$in:["forming","ready","launching","playing"]}}));
  return {...actor,grouped,credential,blocked:await blockedPlayers(actor.id)};
}

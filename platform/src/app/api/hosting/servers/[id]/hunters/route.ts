import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import dbConnect from "@/lib/db";
import Server from "@/lib/models/CommunityServer";
import Subscription from "@/lib/models/DedicatedSubscription";
import User from "@/lib/models/User";
import { getHunterLogin } from "@/lib/gameHost/client";
import { isPendingDedicatedProfile } from "@/lib/dedicatedHosting/pendingGames";

const key="monster-hunter-frontier:base";
const valid=(id:unknown):id is string=>typeof id==="string" && /^[a-f0-9]{24}$/.test(id);
function reply(data:unknown,status=200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie, Authorization"}});
}
const missing=()=>reply({error:"Room unavailable or invitation required."},404);

export async function POST(req:Request,ctx:{params:Promise<{id:string}>}) {
  if(isPendingDedicatedProfile(key)) return missing();
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json") return reply({},415);
  const {id}=await ctx.params;
  const user=await getFriendsUserId(req);
  if(!valid(user)||!valid(id)) return missing();
  const input=await req.json().catch(()=>null);
  if(!input || !["login","list","add","remove"].includes(input.action)) return reply({},400);
  await dbConnect();
  const filter={_id:id,gameSlug:"monster-hunter-frontier",profileKey:key,ownerType:"user",editionSlug:null,mod:null};
  const server=await Server.findOne(filter).select("+frontierHunters");
  if(!server) return missing();
  const owner=String(server.ownerId)===user;
  const ids:string[]=(server.frontierHunters||[]).map(String);
  if(!owner && (!ids.includes(user)||input.action!=="login")) return missing();
  const subscription={_id:server.dedicatedSubscriptionId,userId:server.ownerId,status:"active"};
  if(!server.dedicatedSubscriptionId||!await Subscription.exists(subscription))return missing();
  if(input.action==="login"){
    if(server.runtimeState!=="running"||server.desiredState!=="running"||!server.host||!server.port||!server.runtimeId)
      return reply({error:"Wait for the owner to start this room."},409);
    const login=await getHunterLogin(id,user,server.runtimeId).catch(()=>null);
    if(!login)return reply({error:"The hunter login service is unavailable."},503);
    if(!await Server.exists({...filter,ownerId:server.ownerId,dedicatedSubscriptionId:server.dedicatedSubscriptionId,
        runtimeId:server.runtimeId,runtimeState:"running",desiredState:"running",...(owner?{}:{frontierHunters:user})})
        || !await Subscription.exists(subscription)) return missing();
    return reply({...login,host:server.host,sign:server.port,entrance:server.port+1,channel:server.port+2});
  }
  if(input.action==="list"){
    const users=await User.find({_id:{$in:ids}}).select("username");
    return reply({hunters:ids.map(id=>({id,name:users.find(u=>String(u._id)===id)?.username||"Deleted user"}))});
  }
  const add=input.action==="add";
  let member=input.member;
  if(add) {
    if(typeof input.name!=="string"||!input.name.trim()||input.name.length>100)return reply({},400);
    member=String((await User.findOne({username:input.name.trim()}).select("_id"))?._id);
  }
  if(!valid(member)||member===user)return reply({error:"Choose another PlayBound user by exact username."},400);
  const result=await Server.updateOne({...filter,ownerId:user,dedicatedSubscriptionId:server.dedicatedSubscriptionId,
    runtimeState:"stopped",desiredState:"stopped",...(add?{"frontierHunters.255":{$exists:false}}:{})},
    add?{$addToSet:{frontierHunters:member}}:{$pull:{frontierHunters:member}});
  return result.matchedCount?reply({ok:true}):reply({error:"Stop the room before editing the roster. Up to 256 guests are allowed."},409);
}

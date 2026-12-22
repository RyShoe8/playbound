import { getGame } from "@/lib/catalog";
import { getEditionBySlug } from "@/lib/editions";
import { NextRequest,NextResponse } from "next/server";
import { createHash,randomBytes } from "node:crypto";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import PartyMessage from "@/lib/models/PartyMessage";
import { inPreview } from "@/lib/preview";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { capacitySource,getPartySlotContext } from "@/lib/entitlements/pool";
import { baseSeats,partyCapacity,partySizeLimit } from "@/lib/entitlements/slots";
import { roomForVisitor, type Visitor } from "@/lib/playTogether/party/visitor";

const action = z.discriminatedUnion("action", [
  z.object({action:z.literal("enter")}), z.object({action:z.literal("leave")}),
  z.object({action:z.literal("ping")}), z.object({action:z.literal("say"),content:z.string().trim().min(1).max(500)})
]);
const fail=(error:string,status=403)=>NextResponse.json({error},{status});
const ttl=120_000;
export async function POST(req:NextRequest, ctx:{params:Promise<{id:string}>}) {
  const {id}=await ctx.params;
  if (!inPreview("party") || !/^[a-f0-9]{24}$/.test(id)) return fail("Party not found",404);
  if (req.headers.get("origin") !== req.nextUrl.protocol+"//"+req.headers.get("host") || !req.headers.get("content-type")?.startsWith("application/json")) return fail("Open the invite in PlayBound.");
  const parsed=action.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return fail("Invalid message",400);
  const input=parsed.data;
  if(await getFriendsUserId(req)) return fail("Join with your account.");
  await dbConnect();
  const name="pb-visitor-"+id, path="/api/parties/"+id+"/visitor";
  const existing=req.cookies.get(name)?.value;
  const token=existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString("hex");
  const ticket=createHash("sha256").update(id+"."+token).digest("hex");
  const now=new Date(), expires=new Date(now.getTime()+ttl);
  const filter={_id:id,visibility:"public",passwordHash:null,status:{$in:["forming","ready","launching","playing"]}};
  const p=await Party.findOne(filter).select("+roomVisitors").lean();
  if (!p) return fail("This party is closed or requires a member invitation.",410);
  const visitors:Visitor[]=(p.roomVisitors || []).filter((v:Visitor)=>v.expires>now);
  let visitor=visitors.find(v=>v.ticket===ticket);
  if(input.action==="leave"){
    await Party.updateOne(filter,{$pull:{roomVisitors:{ticket}}},{timestamps:false});
    const out=NextResponse.json({left:true});
    out.cookies.set(name,"",{path,maxAge:0});
    return out;
  }
  if(!visitor) {
    if(input.action!=="enter")return fail("Your visit expired. Reopen the invitation.",401);
    const seats=await getPartySlotContext({leaderId:String(p.leaderId),memberCount:p.members.length,fresh:true,party:capacitySource(p)});
    // A visitor can occupy free space but cannot spend or activate a subscription.
    const limit=Math.min(p.maxSize,partySizeLimit(p.maxSize,seats),partyCapacity(seats),baseSeats(seats));
    const active={$filter:{input:{$ifNull:["$roomVisitors",[]]},as:"v",cond:{$gt:["$$v.expires",now]}}};
    visitor={ticket,entered:now,expires,label:"Guest "+ticket.slice(0,5).toUpperCase()};
    const claim=await Party.updateOne({...filter,gameSlug:p.gameSlug,editionSlug:p.editionSlug??null,maxSize:p.maxSize,
      $expr:{$and:[{$lt:[{$add:[{$size:"$members"},{$size:active}]},limit]},
        {$not:[{$in:[ticket,{$map:{input:active,as:"v",in:"$$v.ticket"}}]}]}]}},
      [{$set:{roomVisitors:{$concatArrays:[active,[visitor]]}}}],{updatePipeline:true,timestamps:false});
    if(!claim.modifiedCount)return fail("This party is full or changed. Try again.",409);
  } else if(input.action==="say" || expires.getTime()-visitor.expires.getTime()>40000) {
    const sending=input.action==="say";
    const update=await Party.updateOne({...filter,roomVisitors:{$elemMatch:{
      ticket,expires:{$gt:now},...(sending?{$or:[{lastMessage:null},{lastMessage:{$lt:new Date(now.getTime()-1500)}}]}:{})
    }}},{$set:{"roomVisitors.$.expires":expires,...(sending?{"roomVisitors.$.lastMessage":now}:{})}},{timestamps:false});
    if(!update.modifiedCount)return fail("Please wait a moment and try again.",429);
    if(input.action==="say")await PartyMessage.create({partyId:p._id,username:visitor.label,userId:null,content:input.content});
  }
  const safe=roomForVisitor(p);
  if(!safe)return fail("This party is no longer open.",410);
  const [messages,selection]=await Promise.all([
    PartyMessage.find({partyId:p._id,createdAt:{$gte:visitor.entered}}).select("content username").sort({createdAt:-1,_id:-1}).limit(60).lean(),
    visitorSelection(p.gameSlug,p.editionSlug).catch(()=>null),
  ]);
  const room={
    ...safe,
    game:selection?safe.game:null,
    title:selection?.title ?? null,edition:selection?.edition ?? null,cover:selection?.cover ?? null,
    status:p.status,mode:p.hostMode??null,
    playing:p.members.length,guests:visitors.length+Number(!visitors.includes(visitor)),
    capacity:p.maxSize,
  };
  const response=NextResponse.json({room,label:visitor.label,messages:messages.reverse()},{headers:{"Cache-Control":"no-store"}});
  if(token!==existing)response.cookies.set(name,token,{httpOnly:true,secure:req.nextUrl.protocol==="https:",sameSite:"strict",path,maxAge:86400});
  return response;
}

// Public catalog only. An unpublished game or edition must not be discoverable
// through a visitor link. Never send the install recipe or the rest of the party.
async function visitorSelection(slug:string,editionSlug?:string|null) {
  if(!slug)return null;
  const game=await getGame(slug);
  if(!game)return null;
  const custom=editionSlug && editionSlug!=="official";
  const edition=custom ? await getEditionBySlug(game,editionSlug,{includeHidden:false}) : null;
  if(custom && (!edition || edition.visibility!=="public"))return null;
  const cover=edition?.branding?.heroImage || game.coverImage;
  return {title:game.title,edition:edition?.name??null,cover:cover?.startsWith("https://")?cover:null};
}

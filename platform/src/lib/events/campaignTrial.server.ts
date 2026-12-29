import mongoose from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { getGame } from "@/lib/catalog";
import { getEditionBySlug } from "@/lib/editions";
import { isPublicPartyEdition } from "@/lib/multiplayer/catalogParty";
import { createParty } from "@/lib/playTogether/party";
import { managedCard } from "./campaignScoring";
import { trialActive } from "./campaignAvailability.server";
import { canAccessTesting } from "@/lib/requestIncludesTesting";
import { isTrial,trialInfo } from "../../../public/library-owned/campaignTrials.mjs";
import { previewCards } from "../../../public/library-owned/campaignSamples.mjs";

// Check the account bound to this exact request, including launcher requests.
// A stale session or a different browser account cannot grant test access.
export async function campaignTester(id?:string|null) {
  if (!id || !mongoose.isObjectIdOrHexString(id)) return false;
  await dbConnect();
  const account = await User.findById(id).select("role tester").lean<{role?:string;tester?:boolean}>();
  return canAccessTesting(account);
}

export const trialCommand=z.object({
  action:z.literal("playtest"),key:z.string().max(100),
  operation:z.enum(["status","party","begin","result","again"]),
  revision:z.string().uuid().optional(),winner:z.number().int().min(-1).max(499).optional(),
  partyId:z.string().regex(/^[0-9a-f]{24}$/).optional(),
}).strict();
type Command=z.infer<typeof trialCommand>;
type TestRun={
  _id:string; key:string; revision:string; results:number[]; retries:number[]; updatedAt:Date;
};
const fail=(error:string,status=409)=>({error,status});

// Unranked scorecards are independent of event_campaigns. A party may reform
// on a later night. Only the same members and exact game/edition see their run.
// Do not persist names, chat, player identifiers, server addresses or telemetry.
export async function runTrial(user:string, input:Command) {
  const card=previewCards.find(c=>c.key===input.key);
  if(!card || !isTrial(card) || !managedCard(card))return fail("Unknown playtest.",404);
  if(!await campaignTester(user))return fail("This campaign is in testing.",403);
  const game=await getGame(card.slug);
  if(!game)return fail("Game unavailable.",404);
  const edition=card.edition??"official";
  if(edition!=="official"){
    const item=await getEditionBySlug(game,edition);
    if(!item || !isPublicPartyEdition(item))return fail("Campaign edition unavailable.",404);
  }
  await dbConnect();
  const parties=await Party.find({status:{$in:["forming","ready","launching","playing"]},
    $or:[{leaderId:user},{"members.userId":user}]}).select("leaderId members.userId gameSlug editionSlug tournamentMatchId campaign eventId")
    .limit(2).lean<{_id:unknown;leaderId:unknown;members:{userId:unknown}[];gameSlug:string;editionSlug?:string;
      tournamentMatchId?:unknown;campaign?:unknown;eventId?:unknown}[]>();
  const p=parties[0], active=await trialActive(input.key);
  const [min,max]=card.players??[2,8];
  if(!p){
    if(input.operation==="status")return {active};
    if(input.operation!=="party" || !active)return fail("Start an active playtest with a party.");
    const created=await createParty({userId:user,gameSlug:card.slug,editionSlug:edition,
      name:card.title.slice(0,60),visibility:"friends",maxSize:max});
    if("error" in created)return fail(created.error,created.status);
    return {partyId:created.party.id};
  }
  const partyId=String(p._id);
  if(parties.length!==1 || p.gameSlug!==card.slug || (p.editionSlug||"official")!==edition ||
    p.tournamentMatchId || p.campaign || p.eventId){
    return fail("You already have a party. Use a regular party for "+card.game+
      (edition==="official"?"":" ("+edition+")")+". Your current party hasn’t changed.");
  }
  if(input.operation==="party")return {partyId};
  const leader=String(p.leaderId)===user;
  const members=[...new Set([String(p.leaderId),...p.members.map(m=>String(m.userId))])].sort();
  const n=members.length;
  if(n<min || n>max || (card.slug==="goldeneye-source" && n%2)){
    if(input.operation!=="status")return fail("Roster changed. Refresh the playtest.");
    return {active,partyId,waiting:n<min?"Invite "+(min-n)+" more to play.":n>max?"This playtest supports up to "+max+" players.":"GoldenEye needs two even teams."};
  }
  const individual=trialInfo(card.slug)?.race || (card.versus && max===2);
  let choices=card.versus ? ["Red","Blue"] : ["Cleared"];
  if(card.slug==="project-reality-bf2")choices=["Faction 1","Faction 2"];
  if(individual){
    const users=await User.find({_id:{$in:members}}).select("username").lean<{_id:unknown;username:string}[]>();
    choices=members.map((id,i)=>users.find(u=>String(u._id)===id)?.username||"Player "+(i+1));
  }
  // A version token binds a button to one specific roster and stage. Two
  // tabs submitting the same result cannot accidentally skip a stage.
  const _id=createHash("sha256").update(JSON.stringify([card.key,edition,members])).digest("hex");
  const table=mongoose.connection.db!.collection<TestRun>("campaign_playtests");
  let run=await table.findOne({_id});
  if(input.operation!=="status"){
    if(!leader)return fail("Only the party leader can update this scorecard.",403);
    if(input.partyId!==partyId || input.revision!==run?.revision)return fail("Party or score changed. Refresh the playtest.");
    const make=()=>({_id,key:card.key,revision:randomUUID(),results:[],retries:Array<number>(card.chapters).fill(0),updatedAt:new Date()});
    if(input.operation==="begin"){
      if(!active || run)return fail("Playtest unavailable or already started.");
      const next=make();
      try {await table.insertOne(next);} catch(error){
        if((error as {code?:number}).code===11000)return fail("Playtest already started. Refresh the scorecard.");
        throw error;
      }
      run=next;
    }else{
      if(!run)return fail("Begin the playtest first.");
      const i=run.results.length;
      const previous=run.revision;
      if(input.operation==="again"){
        if(!active || i!==card.chapters)return fail("Finish the current playtest first.");
        run=make();
      }else{
        if(i>=card.chapters)return fail("This playtest has already finished.");
        if(input.winner===undefined || input.winner>=choices.length)
          return fail("Choose a valid result for the current stage.",400);
        if(input.winner===-1)run.retries[i]++;
        else run.results.push(input.winner);
        run.revision=randomUUID();
        run.updatedAt=new Date();
      }
      const saved=await table.replaceOne({_id,revision:previous},run);
      if(!saved.matchedCount)return fail("Score already changed. Refresh the playtest.");
    }
  }
  return {active,partyId,leader,choices,size:n,run:run?{results:run.results,retries:run.retries,revision:run.revision}:null};
}

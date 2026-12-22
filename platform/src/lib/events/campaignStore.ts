import {campaignRepository,type CampaignDocument} from "./campaignRepository";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import type {Campaign} from "./campaign";
export async function campaignTable(){
  await dbConnect();
  const db=mongoose.connection.db;
  if(!db)throw Error("Campaign store unavailable");
  return db.collection<CampaignDocument>("event_campaigns");
}
export async function currentCampaign(eventId:string){
  return campaignRepository(await campaignTable()).get(eventId);
}
export async function persistCampaign(previous:Campaign|null, next:Campaign) {
  await campaignRepository(await campaignTable()).save(previous,next);
}

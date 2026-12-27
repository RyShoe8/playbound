import { Types } from "mongoose";
import {avatarUrl} from "@/lib/avatarUrl";
import User from "@/lib/models/User";
import DiscussionReaction from "@/lib/models/DiscussionReaction";

export type ThreadData = {
  photos: Record<string,string>;
  scores: Record<string,number>;
  votes: Record<string,number>;
  viewer?: string;
};

export async function authorPhotos(posts:{authorId:unknown}[]):Promise<Record<string,string>>{
  const ids=[...new Set(posts.map(p=>String(p.authorId)).filter(id=>Types.ObjectId.isValid(id)))];
  if(!ids.length)return {};
  const users=await User.find({_id:{$in:ids}}).select("_id image").lean();
  const photos:Record<string,string>={};
  for(const user of users){
    const id=String(user._id),url=avatarUrl(user.image,id);
    if(url)photos[id]=url;
  }
  return photos;
}

type Entry={_id:string;authorId:string};
export async function threadData(topic:Entry,replies:Entry[],viewer?:string):Promise<ThreadData>{
  const entries = [topic,...replies];
  const [profiles,summary] = await Promise.all([
    authorPhotos(entries),
    DiscussionReaction.aggregate<{_id:Types.ObjectId;score:number;vote:number}>([
      {$match:{$or:[{targetType:"topic",targetId:new Types.ObjectId(topic._id)},
        {targetType:"reply",targetId:{$in:replies.map(r=>new Types.ObjectId(r._id))}}]}},
      {$group:{_id:"$targetId",score:{$sum:{$ifNull:["$value",1]}},
        vote:{$sum:{$cond:[{$eq:[{$toString:"$userId"},viewer??""]},{$ifNull:["$value",1]},0]}}}}
    ])
  ]);
  return {photos:profiles,
    scores:Object.fromEntries(summary.map(s=>[String(s._id),s.score])),
    votes:Object.fromEntries(summary.map(s=>[String(s._id),s.vote])),viewer};
}

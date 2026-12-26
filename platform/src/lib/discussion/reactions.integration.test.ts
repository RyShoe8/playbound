import {beforeAll,afterAll,it,expect,vi} from "vitest";
import mongoose, {Types} from "mongoose";
import {MongoMemoryServer} from "mongodb-memory-server";
import User from "@/lib/models/User";
import DiscussionTopic from "@/lib/models/DiscussionTopic";
import DiscussionReply from "@/lib/models/DiscussionReply";
import DiscussionReaction from "@/lib/models/DiscussionReaction";
import {threadData} from "./participants";
import {POST} from "@/app/api/community/reactions/route";

const {session}=vi.hoisted(()=>({session:{user:{id:""}}}));
vi.mock("@/lib/db",()=>({default:async()=>mongoose}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("next-auth/next",()=>({getServerSession:async()=>session}));
vi.mock("@/lib/discussion/permissions",()=>({loadPosterGate:async()=>({ok:true})}));

let mongo:MongoMemoryServer;
beforeAll(async()=>{
 mongo=await MongoMemoryServer.create();
 await mongoose.connect(mongo.getUri(),{dbName:"isolated-thread"});
 await DiscussionReaction.init();
},120000);
afterAll(async()=>{await mongoose.disconnect();await mongo?.stop()});
it("preserves old helpful marks, counts one vote, allows undo and rejects self votes",async()=>{
 const viewer=new Types.ObjectId(), author=new Types.ObjectId(), topicId=new Types.ObjectId(), replyId=new Types.ObjectId();
 session.user.id=String(viewer);
 await User.collection.insertOne({_id:author,username:"Player",community:{helpfulCount:1}});
 await DiscussionTopic.collection.insertOne({_id:topicId,authorId:author,status:"published"});
 await DiscussionReply.collection.insertOne({_id:replyId,topicId,authorId:author,status:"published"});
 await DiscussionReaction.collection.insertOne({targetType:"reply",targetId:replyId,userId:new Types.ObjectId(),reaction:"helpful"});
 const vote=(value:number)=>POST(new Request("https://app.invalid/api/community/reactions",{method:"POST",body:JSON.stringify({targetType:"reply",targetId:String(replyId),value})}));
 const summary=()=>threadData({_id:String(topicId),authorId:String(author)},[{_id:String(replyId),authorId:String(author)}],String(viewer));
 expect((await summary()).scores[String(replyId)]).toBe(1);
 expect((await vote(1)).ok).toBe(true);
 expect((await vote(1)).ok).toBe(true);
 expect((await summary()).scores[String(replyId)]).toBe(2);
 expect((await vote(-1)).ok).toBe(true);
 expect((await summary()).votes[String(replyId)]).toBe(-1);
 expect((await summary()).scores[String(replyId)]).toBe(0);
 expect((await vote(0)).ok).toBe(true);
 expect((await summary()).scores[String(replyId)]).toBe(1);
 expect((await User.collection.findOne({_id:author}))?.community.helpfulCount).toBe(1);
 session.user.id=String(author);
 expect((await vote(1)).status).toBe(403);
 await DiscussionReply.collection.updateOne({_id:replyId},{$set:{status:"removed"}});
 expect((await vote(-1)).status).toBe(404);
});

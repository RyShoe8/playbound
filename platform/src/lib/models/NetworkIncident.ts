import {Schema,model,models} from "mongoose";

const incident=new Schema({
  _id:String,node:String,game:String,room:String,kind:String,version:Number,level:String,
  reasons:[String],active:Boolean,pps:Number,filtered:Number,
  claimedAt:Date,at:{type:Date,expires:90*86400},delivered:{type:Boolean,default:false},
});
incident.index({game:1,at:-1});
incident.index({node:1,room:1,at:-1});
export const NetworkIncident=models.NetworkIncident||model("NetworkIncident",incident);

const preference=new Schema({_id:String,userId:String,serverId:String,notify:Boolean,lastReport:Number});
export const NetworkPreference=models.NetworkPreference||model("NetworkPreference",preference);

import { createHash, randomBytes } from "node:crypto";
import { connection, Types } from "mongoose";
import User from "@/lib/models/User";
import { isFounderAdminEmail } from "@/lib/admin";
import { sendMail } from "@/lib/mailer";

const minute = 60_000;
const hash = (id: string, code: string) => createHash("sha256").update(id + "/" + code).digest("hex");
const invalid = "That code is incorrect or has expired. Try again or request a new one.";

// Check again in the worker in case a pending checkout finished after confirmation.
// Never delete a billing record that could still renew or orphan a rented server.
export async function deletionBlocker(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error("Invalid account");
  const db = connection.db!;
  const owner = { $in: [id, new Types.ObjectId(id)] };
  const [server, plan, forge, pass, party] = await Promise.all([
    db.collection("communityservers").findOne({ownerId: owner, ownerType: "user"}, {projection:{_id:1}}),
    db.collection("dedicatedsubscriptions").findOne({userId:owner, status:{$nin:["expired","canceled"]}}),
    db.collection("selfhostedaccounts").findOne({owner:id, billingState:{$exists:true,$nin:["canceled","refunded",null]}}),
    db.collection<{_id:string}>("multipasssubscriptions").findOne({_id:id,$or:[
      {status:{$nin:["none","canceled","incomplete_expired",null]}}, {pendingUntil:{$gt:new Date()}},
    ]}),
    db.collection("parties").findOne({status:{$in:["forming","ready","launching","playing"]},
      $or:[{leaderId:owner},{"members.userId":owner}]},{projection:{_id:1}}),
  ]);
  if (plan || forge || server) return {error:"Remove your hosted servers and let your hosting plan end before deleting your account. This keeps you from losing access while you’re still being billed.", href:"/hosting/servers", label:"Manage hosting"};
  if (pass) return {error:"Cancel Multi Pass and wait for it to end, or let your pending checkout expire first.",href:"/multi-pass",label:"Manage Multi Pass"};
  if (party) return {error:"Leave your active party before deleting your account.",href:"/multiplayer",label:"Go to your party"};
  return null;
}

export async function requestDeletion(id: string, code?: string) {
  const user = await User.findOne({_id:id, disabled:{$ne:true}, deletionRequestedAt:{$exists:false}}).select("email").lean();
  if (!user?.email) return {error:"Sign in again to continue.",status:401};
  if (isFounderAdminEmail(user.email)) return {error:"Transfer ownership of PlayBound before deleting this account.",status:403};
  const blocker = await deletionBlocker(id);
  if (blocker) return {...blocker,status:409};
  const now = Date.now();
  const account = {_id:id,email:user.email,disabled:{$ne:true},deletionRequestedAt:{$exists:false}};
  if (code === undefined) {
    if (!process.env.BREVO_API_KEY) return {error:"We can’t send a confirmation email right now. Please contact support.",status:503};
    const secret = randomBytes(6).toString("hex").toUpperCase();
    const deletionCodeHash = hash(id,secret);
    const sent = await User.updateOne({...account,$or:[
      {deletionCodeExpires:{$lte:new Date(now+9*minute)}},{deletionCodeExpires:{$exists:false}},
    ]},{$set:{deletionCodeHash,deletionCodeExpires:new Date(now+10*minute),deletionCodeEmail:user.email,deletionCodeAttempts:0}});
    if (!sent.matchedCount) return {error:"Wait a minute before requesting another code.",status:429};
    try {
      await sendMail(user.email,"Confirm deletion of your PlayBound account",
        "<h2>Delete your PlayBound account?</h2><p>Only enter this code on PlayBound if you want to permanently delete your account and data.</p><p><strong>"+secret+"</strong></p><p>The code expires in 10 minutes. If you didn’t request it, ignore this email and never share the code.</p>");
    } catch {
      return {error:"The email didn’t go through. Please try again in a minute.",status:503};
    }
    return {sent:true,status:200};
  }
  const pending = {...account,deletionCodeEmail:user.email,deletionCodeExpires:{$gt:new Date(now)},deletionCodeAttempts:{$lt:5}};
  const deletionCodeHash = hash(id,code);
  // Consuming the code, disabling access and queueing cleanup are one write.
  // Allow the last signed save URL (15 minutes) and cached sessions to expire.
  const result = await User.updateOne({...pending,deletionCodeHash},{
    $set:{disabled:true,deletionRequestedAt:new Date(now),deletionDueAt:new Date(now+20*minute)},
    $unset:{deletionCodeEmail:1,deletionCodeHash:1,deletionCodeExpires:1,deletionCodeAttempts:1,
      launcherTokenHash:1,launcherTokenCreatedAt:1,launcherHandoffHash:1,launcherHandoffExpiresAt:1,
      verificationTokenHash:1,verificationTokenExpires:1,passwordResetTokenHash:1,passwordResetTokenExpires:1},
  });
  if (!result.matchedCount) {
    await User.updateOne(pending,{$inc:{deletionCodeAttempts:1}});
    return {error:invalid,status:400};
  }
  return {queued:true,status:202};
}

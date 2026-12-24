import mongoose from "mongoose";
import dbConnect from "./db";
import CatalogGame from "./models/CatalogGame";
import CatalogMod from "./models/CatalogMod";
import Edition from "./models/Edition";
import GameSubmission from "./models/GameSubmission";
import User from "./models/User";
import { draftEditor, type DraftRef } from "./submissionDecision";

const unclaimed = {
  submittedBy: null, ownerUserId: null, status: "approved", draftId: { $type: "objectId" },
  decision: { $in: ["game", "playtest", "edition", "mod"] },
};

export async function availableSubmissionDrafts(userId: string) {
  await dbConnect();
  const user = await User.findOne({ _id: userId, emailVerified: true, disabled: { $ne: true } }).select("email").lean();
  if (!user?.email) return [];
  return GameSubmission.find({ ...unclaimed, contactEmail: user.email }).select("title").lean();
}

// Never use a supplied email, slug or target ID to grant ownership.
export async function claimSubmissionDraft(userId: string, id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  await dbConnect();
  return mongoose.connection.transaction(async session => {
    const user = await User.findOne({ _id: userId, emailVerified: true, disabled: { $ne: true } })
      .select("email").session(session).lean();
    if (!user?.email) return null;
    const item = await GameSubmission.findOne({ ...unclaimed, _id: id, contactEmail: user.email })
      .session(session).lean<DraftRef>();
    if (!item) return null;
    const filter = { _id: item.draftId, ownerUserId: null };
    const assignment = { $set: { ownerUserId: userId, managedBy: "developer" } };
    const updated = item.decision === "edition"
      ? await Edition.findOneAndUpdate(filter, { $set: { ownerUserId: userId } }, { session })
      : item.decision === "mod"
        ? await CatalogMod.findOneAndUpdate(filter, assignment, { session })
        : await CatalogGame.findOneAndUpdate({ ...filter, submissionId: id }, assignment, { session });
    if (!updated) return null;
    await GameSubmission.updateOne({ _id: id }, { $set: { ownerUserId: userId } }, { session });
    return draftEditor({ ...item, draftSlug: updated.slug });
  });
}

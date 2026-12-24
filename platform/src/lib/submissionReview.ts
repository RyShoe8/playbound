import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { mongoVisibleFilter } from "./catalogStatus";
import { editions as builtInEditions } from "./data/editions";
import { currentEditionSlug, isBaseGameEditionRow, retiredEditionRedirect } from "./editionRedirects";
import { CONTACT_EMAIL } from "./contact";
import { emptyGameDraft, slugifyTitle } from "./gamePayload";
import { emptyModDraft } from "./modPayload";
import { sendMail } from "./mailer";
import { escapeHtml } from "./newsletterEmail";
import { absoluteUrl } from "./site";
import CatalogGame from "./models/CatalogGame";
import CatalogMod from "./models/CatalogMod";
import Edition from "./models/Edition";
import GameSubmission from "./models/GameSubmission";
import Notification from "./models/Notification";
import User from "./models/User";
import type { SubmittedDetails } from "./submissionFields";
import { decisionMessage, draftEditor, outcomes, type Outcome, type DraftRef } from "./submissionDecision";

export const reviewSchema = z.object({
  decision: z.enum(outcomes),
  baseGameSlug: z.string().trim().min(1).max(200).optional(),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens.").optional(),
  adminNotes: z.string().trim().max(2000).optional(),
}).strict();

type Review = z.infer<typeof reviewSchema>;
type Submission = SubmittedDetails & {
  _id: mongoose.Types.ObjectId;
  title: string;
  description: string;
  license?: string;
  githubRepo?: string;
  baseGameSlug?: string;
  contactEmail: string;
  submittedBy?: mongoose.Types.ObjectId;
};
type Receipt = DraftRef & {
  decision: Outcome;
  parentTitle?: string;
  ownerUserId?: unknown;
  title: string;
  contactEmail: string;
};

export class ReviewError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

async function makeDraft(item: Submission, review: Review, ownerUserId: string | null, session: ClientSession) {
  const { decision } = review;
  const slug = review.slug || slugifyTitle(item.title).replace(/-$/, "");
  if (slug.length < 2) throw new ReviewError("Enter a page slug with at least two characters.", 400);
  const githubRepo = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)\/?$/i.exec(item.githubRepo || "")?.[1] || null;
  const capabilities = {
    features: item.features || [],
    hasControllerSupport: item.features?.includes("Controller Support") ? true : null,
  };
  const fields = {
    slug, ownerUserId, title: item.title, tagline: item.title, description: item.description,
    website: item.website, githubRepo, license: item.license || "Not specified",
    managedBy: ownerUserId ? "developer" : "admin", published: false,
    // Never attach an unreviewed submission to an existing developer's studio.
    developerSlug: `submission-${item._id}`,
  };
  if (decision === "edition" || decision === "mod") {
    if (decision === "mod" && item.kind !== "mod") throw new ReviewError("Choose a game, edition or Playtest.", 400);
    const base = await CatalogGame.findOne({
      slug: review.baseGameSlug || item.baseGameSlug || "", ...mongoVisibleFilter(),
    }).select("_id slug title").session(session).lean();
    if (!base) throw new ReviewError("Choose a published base game.", 400);
    // A hidden database row would also displace an existing built-in edition.
    if (decision === "edition" && (
      isBaseGameEditionRow({ gameSlug: base.slug, slug }) ||
      retiredEditionRedirect(base.slug, slug) !== null ||
      currentEditionSlug(base.slug, slug) !== slug ||
      builtInEditions.some(entry => entry.gameSlug === base.slug && entry.slug === slug)
    )) {
      throw new ReviewError("That edition address is reserved. Choose a different slug.", 400);
    }
    const draft = decision === "edition"
      ? new Edition({
        slug, gameId: base._id, gameSlug: base.slug, ownerUserId, ...capabilities,
        name: item.title, description: item.description, shortDescription: item.description.slice(0, 300),
        links: { website: item.website, github: githubRepo ? `https://github.com/${githubRepo}` : "" },
        license: item.license || null, type: "community", installMethod: "manual",
        status: "coming_soon", visibility: "hidden", isDefault: false, verified: false, verificationLevel: "untested",
      })
      : new CatalogMod({ ...emptyModDraft(base.slug), ...fields, downloadKind: githubRepo ? "github-zip" : "external" });
    await draft.save({ session });
    return { draftId: draft._id, draftSlug: slug, parentSlug: base.slug, parentTitle: base.title };
  }
  if (await CatalogGame.exists({ previousSlugs: slug }).session(session)) {
    throw new ReviewError("A game already uses that address. Choose a different slug.");
  }
  const draft = new CatalogGame({
    ...emptyGameDraft(), ...fields, ...capabilities, genres: item.genres || [], submissionId: item._id,
    status: decision === "playtest" ? "playtest" : "draft",
  });
  await draft.save({ session });
  return { draftId: draft._id, draftSlug: slug };
}

function notice(item: Receipt) {
  const rejection = item.decision === "reject";
  const prefix = rejection ? "An update on" : item.decision === "playtest" ? "Approved for Playtest" : "Approved";
  const title = `${prefix} — ${item.title.replace(/[\r\n]+/g, " ")}`;
  const body = decisionMessage(item.decision, item.parentTitle);
  const href = rejection ? "/feedback" : item.ownerUserId ? draftEditor(item)! : "/developer";
  return { title, body, href };
}

// The pending-state transition, the private draft and the account alert commit together.
// External email runs only once the transaction has committed, including after a driver retry.
export async function decideSubmission(id: string, review: Review) {
  const receipt = await mongoose.connection.transaction(async session => {
    const item = await GameSubmission.findOneAndUpdate(
      { _id: id, status: "pending" },
      { $set: {
        decision: review.decision, status: review.decision === "reject" ? "rejected" : "approved",
        adminNotes: review.adminNotes || null, decidedAt: new Date(),
      } }, { returnDocument: "after", session }
    ).lean<Submission>();
    if (!item) {
      if (!await GameSubmission.exists({ _id: id }).session(session)) throw new ReviewError("Submission not found.", 404);
      throw new ReviewError("Another reviewer already decided this submission. Refresh to see the result.");
    }
    const user = await User.findOne({
      ...(item.submittedBy ? { _id: item.submittedBy } : { email: item.contactEmail, emailVerified: true }),
      disabled: { $ne: true },
    }).select("_id").session(session).lean();
    const approved = review.decision !== "reject";
    if (approved && item.submittedBy && !user) throw new ReviewError("The submitting account is no longer available.");
    const ownerUserId = approved && user ? String(user._id) : null;
    const draft = approved ? await makeDraft(item, review, ownerUserId, session) : {};
    const result = { ...item, ...draft, ownerUserId, decision: review.decision };
    await GameSubmission.updateOne({ _id: id }, { $set: {
      ...draft, ownerUserId, emailStatus: "sending", emailAttemptAt: new Date(),
    } }, { session });
    if (user) {
      await new Notification({
        userId: user._id, type: "submission_decision", dedupeKey: `submission:${id}`, ...notice(result),
      }).save({ session });
    }
    return result;
  });
  return deliverDecision(id, receipt);
}

async function deliverDecision(id: string, item: Receipt) {
  const { title, body, href } = notice(item);
  const label = item.decision === "reject" ? "Ask the team a question" : item.ownerUserId ? "Edit your page" : "Claim your page";
  const instructions = item.decision === "reject"
    ? "Reply to this email if you’d like to talk through our decision."
    : item.ownerUserId ? "Sign in to your PlayBound account to manage the page. It will stay private until staff publish it."
    : "To claim your draft, sign in or create a PlayBound account using this email address. Verify your email, then open the Developer Portal and choose Claim page.";
  let emailStatus: "sent" | "failed" = "sent";
  try {
    if (!process.env.BREVO_API_KEY) throw new Error("Email delivery is not configured");
    await sendMail(item.contactEmail, `PlayBound · ${title}`,
      `<h2>${escapeHtml(title)}</h2><p>${escapeHtml(body)}</p><p>${instructions}</p>
       <p><a href="${escapeHtml(absoluteUrl(href))}">${label}</a></p>
       <p>Thanks for sharing your work with us,<br>The PlayBound team</p>`, { replyTo: CONTACT_EMAIL });
  } catch {
    console.error("Submission decision email failed", id);
    emailStatus = "failed";
  }
  await GameSubmission.updateOne({ _id: id }, { $set: { emailStatus } });
  return { success: true, emailStatus, editor: draftEditor(item, true) };
}

export async function retryDecisionEmail(id: string) {
  const item = await GameSubmission.findOneAndUpdate({
    _id: id, decision: { $in: outcomes }, status: { $in: ["approved", "rejected"] },
    $or: [{ emailStatus: "failed" }, { emailStatus: "sending", emailAttemptAt: { $lt: new Date(Date.now() - 300_000) } }],
  }, { $set: { emailStatus: "sending", emailAttemptAt: new Date() } }, { returnDocument: "after" }).lean<Receipt>();
  if (!item) throw new ReviewError("This email has already been sent or is still being delivered.");
  return deliverDecision(id, item);
}

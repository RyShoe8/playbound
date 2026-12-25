import { createHmac, randomInt } from "node:crypto";
import { avatarUrl } from "@/lib/avatarUrl";
import { isFounderAdminEmail } from "@/lib/admin";
import dbConnect from "@/lib/db";
import { sendMail, signInCodeEmailHtml } from "@/lib/mailer";
import User from "@/lib/models/User";

/**
 * Signing in with a code sent to the account's own email address.
 *
 * Google refuses to run its sign-in inside an app, and accounts made with
 * Google have no password, so this is how they sign in inside the launcher.
 */
export const SIGN_IN_CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const INVALID = "That code is incorrect or has expired. Try again or request a new one.";

/** Six digits are guessable from a leaked hash, so the hash needs the server's secret. */
function hash(id: string, code: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  return createHmac("sha256", secret).update("sign-in-code/" + id + "/" + code).digest("hex");
}

/** Emails a code if the account exists. Callers must not reveal which happened. */
export async function sendSignInCode(email: string) {
  await dbConnect();
  const user = await User.findOne({ email, disabled: { $ne: true } }).select("_id").lean<{ _id: unknown }>();
  if (!user) return;
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await User.updateOne({ _id: user._id }, { $set: {
    signInCodeHash: hash(String(user._id), code),
    signInCodeExpires: new Date(Date.now() + SIGN_IN_CODE_TTL_MS),
    signInCodeAttempts: 0,
  } });
  await sendMail(email, "Your PlayBound sign-in code", signInCodeEmailHtml(code));
}

/** Spends a code and returns the session user. Throws a message the form can show. */
export async function signInWithCode(rawEmail: unknown, rawCode: unknown) {
  const email = String(rawEmail ?? "").trim().toLowerCase();
  const code = String(rawCode ?? "").replace(/\s/g, "");
  if (!email || !/^\d{6}$/.test(code)) throw new Error(INVALID);
  await dbConnect();
  // Count the guess before checking it, so parallel guesses share one limit.
  const user = await User.findOneAndUpdate({
    email,
    disabled: { $ne: true },
    signInCodeExpires: { $gt: new Date() },
    signInCodeAttempts: { $lt: MAX_ATTEMPTS },
  }, { $inc: { signInCodeAttempts: 1 } }, { returnDocument: "after" }).select("+signInCodeHash");
  if (!user) throw new Error(INVALID);

  const id = String(user._id);
  const firstProof = !user.emailVerified;
  // Matching and removing the code is one write, so it works once. The code
  // reached this inbox, which proves the address just as the emailed link does.
  const spent = await User.updateOne({ _id: user._id, signInCodeHash: hash(id, code) }, {
    $set: { emailVerified: true, ...(isFounderAdminEmail(email) ? { role: "admin" } : {}) },
    $unset: { signInCodeHash: 1, signInCodeExpires: 1, signInCodeAttempts: 1,
      verificationTokenHash: 1, verificationTokenExpires: 1 },
  });
  if (!spent.matchedCount) throw new Error(INVALID);

  if (firstProof) {
    const { redeemFriendInvitesForEmail } = await import("@/lib/friends/redeemInvites");
    void redeemFriendInvitesForEmail(email, id).catch((err) => console.error("redeemFriendInvitesForEmail failed:", err));
    const { redeemHostingAdminInvites } = await import("@/lib/dedicatedHosting/admins");
    void redeemHostingAdminInvites(email, id).catch((err) => console.error("redeemHostingAdminInvites failed:", err));
  }
  return {
    id,
    email: user.email as string,
    name: user.username as string,
    image: avatarUrl(user.image, id),
    role: isFounderAdminEmail(email) ? "admin" as const : user.role,
    tester: Boolean(user.tester),
    needsUsername: Boolean(user.needsUsername),
  };
}

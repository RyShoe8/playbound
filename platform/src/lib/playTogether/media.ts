import { timingSafeEqual } from "node:crypto";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { membership, seatMap } from "@/lib/multiPass/store";

const keyPattern = /^[a-zA-Z0-9_-]{43,128}$/;
const objectId = /^[0-9a-f]{24}$/;
const liveParty = { status: { $ne: "ended" }, voiceEnabled: { $ne: false } };
type Member = { room: string; subject: string; tier: "free" | "premium" };

export function mediaEnabled() {
  const { NUCLEAS_MEDIA_KEY: key, NUCLEAS_MEDIA_CALLBACK_KEY: callback } = process.env;
  return !!key && !!callback && key !== callback && keyPattern.test(key) && keyPattern.test(callback);
}

export function mediaCallbackAuthorized(request: Request) {
  if (!mediaEnabled()) return false;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + process.env.NUCLEAS_MEDIA_CALLBACK_KEY);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Only an authenticated project callback may batch-read current membership.
// Results correspond by index. A change of tier requires a fresh join grant.
export async function validateMembers(members: Member[]) {
  if (
    !Array.isArray(members) ||
    !members.length ||
    members.length > 500 ||
    members.some(
      (m) =>
        !m ||
        typeof m.room !== "string" ||
        !objectId.test(m.room) ||
        typeof m.subject !== "string" ||
        !objectId.test(m.subject) ||
        !["premium", "free"].includes(m.tier),
    )
  )
    return null;
  await dbConnect();
  const [parties, passes] = await Promise.all([
    Party.find({ ...liveParty, _id: { $in: members.map((m) => m.room) } })
      .select("members.userId")
      .lean(),
    seatMap(members.map((m) => m.subject)),
  ]);
  const roster = new Map(
    parties.map((p) => [String(p._id), new Set(p.members.map((m: { userId: unknown }) => String(m.userId)))]),
  );
  return members.map((m) => {
    const tier = (passes.get(m.subject) ?? 0) > 0 ? "premium" : "free";
    return !!roster.get(m.room)?.has(m.subject) && tier === m.tier;
  });
}

export async function issueMediaTicket(room: string, subject: string) {
  if (!mediaEnabled()) return null;
  if (!objectId.test(room) || !objectId.test(subject)) return false;
  await dbConnect();
  if (!(await Party.exists({ ...liveParty, _id: room, "members.userId": subject }))) return false;
  const [user, pass] = await Promise.all([
    User.findById(subject).select("username").lean(),
    membership(subject),
  ]);
  if (!user) return false;
  const response = await fetch("https://browser.nucleas.app/media/v1/sessions", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    headers: { "content-type": "application/json", authorization: "Bearer " + process.env.NUCLEAS_MEDIA_KEY },
    body: JSON.stringify({
      room,
      subject,
      name: user.username.slice(0, 64),
      tier: pass.active ? "premium" : "free",
    }),
  });
  if (!response.ok) return null;
  const { ticket } = await response.json();
  return typeof ticket === "string" && /^[a-zA-Z0-9_-]{43}$/.test(ticket) ? ticket : null;
}

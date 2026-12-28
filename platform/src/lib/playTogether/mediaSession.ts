import { experienceRollout } from "@/lib/experienceRollout";
import { createCipheriv, createDecipheriv, randomBytes, hkdfSync } from "node:crypto";
import { issueMediaTicket, validateMembers, mediaEnabled } from "./media";

type Owner = { room: string; subject: string };
type Session = { session: string; tier: "free" | "premium" };
const gateway = "https://browser.nucleas.app/media/v1/";
const livekit = "wss://browser.nucleas.app/livekit";

export class CallFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Stateless across server instances. Only Nucleas owns live session state.
// The encrypted handle cannot outlive the upstream lease or move between members.
function key() {
  return Buffer.from(
    hkdfSync("sha256", process.env.NUCLEAS_MEDIA_CALLBACK_KEY!, "", "playbound/party-call/v1", 32),
  );
}
function seal(owner: Owner, call: Session) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(owner.room + "/" + owner.subject));
  const body = Buffer.concat([cipher.update(JSON.stringify(call)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
function unseal(owner: Owner, handle: string): Session {
  try {
    const bytes = Buffer.from(handle, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(owner.room + "/" + owner.subject));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
  } catch {
    throw new CallFailure(403, "This call belongs to another session.");
  }
}

async function send(action: "join" | "share" | "leave", token: string, body = {}) {
  const response = await fetch(gateway + action, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (action === "leave" && response.status === 401) return { ok: true };
  if (response.ok) return response.json();
  if (response.status === 401) throw new CallFailure(401, "Call expired. Join again.");
  if (response.status === 403) throw new CallFailure(403, "Check your party membership and voice access.");
  if (response.status === 409)
    throw new CallFailure(
      409,
      action === "share"
        ? "Another screen is live. Choose Watch screen or try again later."
        : "Already connected. Leave the call on your other device or tab first.",
    );
  if (response.status === 429) throw new CallFailure(429, "Voice is full. Try again later.");
  throw new CallFailure(503, "Voice is unavailable. Try again soon.");
}

export type CallAction =
  | { action: "connect" }
  | { action: "share"; session: string; enabled: boolean }
  | { action: "leave"; session: string };

export async function controlCall(owner: Owner, request: CallAction) {
  if (!mediaEnabled()) throw new CallFailure(503, "Voice is unavailable.");
  if (request.action === "connect") {
    if (!experienceRollout().calls) throw new CallFailure(503, "Voice is paused.");
    const ticket = await issueMediaTicket(owner.room, owner.subject);
    if (ticket === false) throw new CallFailure(403, "Join an active party with voice enabled.");
    if (!ticket) throw new CallFailure(503, "Voice is unavailable. Try again soon.");
    const { session, token, url, tier } = await send("join", ticket);
    if (typeof session !== "string" || !/^[\w-]{43}$/.test(session)) throw new Error("Invalid session");
    if (typeof token !== "string" || !token || url !== livekit || !["free", "premium"].includes(tier)) {
      await send("leave", session).catch(() => {});
      throw new CallFailure(503, "Voice configuration unavailable.");
    }
    return { session: seal(owner, { session, tier }), token, url, tier, project: "PlayBound", camera: false };
  }
  const { session, tier } = unseal(owner, request.session);
  if (request.action === "share") {
    if (request.enabled && !(await validateMembers([{ ...owner, tier }]))?.[0])
      throw new CallFailure(403, "Party access changed. Rejoin to share.");
    await send("share", session, { enabled: request.enabled });
  } else {
    await send("leave", session);
  }
  return { ok: true };
}

import RateLimitBucket from "@/lib/models/RateLimitBucket";

type Limit = { max: number; windowMs: number };

const NEW_TOPIC: Limit = { max: 1, windowMs: 30 * 60 * 1000 };
const NEW_REPLY: Limit = { max: 5, windowMs: 10 * 60 * 1000 };
const EST_TOPIC: Limit = { max: 3, windowMs: 60 * 60 * 1000 };
const EST_REPLY: Limit = { max: 20, windowMs: 10 * 60 * 1000 };
const REPORT: Limit = { max: 10, windowMs: 60 * 60 * 1000 };

function isEstablishedAccount(createdAt: Date | string | undefined): boolean {
  if (!createdAt) return false;
  const ageMs = Date.now() - new Date(createdAt).getTime();
  return ageMs >= 7 * 24 * 60 * 60 * 1000;
}

export async function checkRateLimit(
  key: string,
  limit: Limit
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const now = new Date();

  const expiresAt = new Date(now.getTime() + limit.windowMs);
  const expired = { $lte: [{ $ifNull: ["$expiresAt", new Date(0)] }, now] };
  // The returned pre-image decides admission; the same atomic command resets
  // or increments the bucket. Denials neither extend the window nor grow count.
  const consume = () => RateLimitBucket.findOneAndUpdate({ key }, [{ $set: {
    key: { $literal: key },
    count: { $cond: [expired, 1, { $min: [{ $add: [{ $ifNull: ["$count", 0] }, 1] }, limit.max] }] },
    windowStart: { $cond: [expired, now, "$windowStart"] },
    expiresAt: { $cond: [expired, expiresAt, "$expiresAt"] },
  } }], { returnDocument: "before", upsert: true, updatePipeline: true }).lean<{ count: number; expiresAt: Date }>();
  let previous;
  try {
    previous = await consume();
  } catch (error) {
    // Two first callers may race to create a key. Only retry that race;
    // database failures must propagate, rather than silently admitting traffic.
    if ((error as { code?: number }).code !== 11000) throw error;
    previous = await consume();
  }
  if (!previous || previous.expiresAt <= now || previous.count < limit.max) return { ok: true };
  return {
    ok: false,
    retryAfterSec: Math.max(1, Math.ceil((previous.expiresAt.getTime() - now.getTime()) / 1000)),
  };
}

export async function assertTopicRateLimit(
  userId: string,
  createdAt: Date | string | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  const established = isEstablishedAccount(createdAt);
  const limit = established ? EST_TOPIC : NEW_TOPIC;
  const result = await checkRateLimit(`topic:${userId}`, limit);
  if (!result.ok) {
    return {
      ok: false,
      error: `You're posting too quickly. Try again in ${Math.ceil(result.retryAfterSec / 60)} minute(s).`,
    };
  }
  return { ok: true };
}

export async function assertReplyRateLimit(
  userId: string,
  createdAt: Date | string | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  const established = isEstablishedAccount(createdAt);
  const limit = established ? EST_REPLY : NEW_REPLY;
  const result = await checkRateLimit(`reply:${userId}`, limit);
  if (!result.ok) {
    return {
      ok: false,
      error: `You're replying too quickly. Try again in ${Math.ceil(result.retryAfterSec / 60)} minute(s).`,
    };
  }
  return { ok: true };
}

export async function assertReportRateLimit(
  userId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await checkRateLimit(`report:${userId}`, REPORT);
  if (!result.ok) {
    return { ok: false, error: "Too many reports. Try again later." };
  }
  return { ok: true };
}

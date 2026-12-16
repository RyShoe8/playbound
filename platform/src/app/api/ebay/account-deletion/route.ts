import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";
import { ebayApplicationToken } from "@/lib/commerce/ebayBrowse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// eBay signs the exact registered URL, without the challenge query string.
const endpoint = "https://playbound.club/api/ebay/account-deletion";
const headers = { "Cache-Control": "no-store" };

export function GET(request: Request) {
  const challenge = new URL(request.url).searchParams.get("challenge_code");
  if (!challenge) return new Response(null, { status: 400, headers });
  const token = process.env.EBAY_DELETION_VERIFICATION_TOKEN?.trim();
  if (!token || !/^[a-zA-Z0-9_-]{32,80}$/.test(token)) {
    return new Response(null, { status: 503, headers });
  }
  const challengeResponse = createHash("sha256").update(challenge).update(token).update(endpoint).digest("hex");
  return Response.json({ challengeResponse }, { headers });
}

type SigningKey = { key: KeyObject; digest: string; expires: number };
const keys = new Map<string, SigningKey>();

async function publicKey(id: string) {
  const cached = keys.get(id);
  if (cached && cached.expires > Date.now()) return cached;
  const token = await ebayApplicationToken(fetch);
  const response = await fetch("https://api.ebay.com/commerce/notification/v1/public_key/" + encodeURIComponent(id), {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
  });
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error("eBay public key unavailable");
  const data = await response.json();
  const digest = String(data.digest ?? "SHA1").toLowerCase().replace("-", "");
  const base64 = data.key.replace(/-----[A-Z ]+-----|\s/g, "");
  const key = createPublicKey({ key: Buffer.from(base64, "base64"), format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ec" || !["sha1", "sha256"].includes(digest)) return null;
  const result = { key, digest, expires: Date.now() + 3600000 };
  if (keys.size >= 16) keys.clear();
  keys.set(id, result);
  return result;
}

export async function POST(request: Request) {
  const header = request.headers.get("x-ebay-signature");
  if (!header || header.length > 4096) return new Response(null, { status: 412 });
  if (Number(request.headers.get("content-length")) > 65536) return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 65536) return new Response(null, { status: 413 });
  let kid: string, signature: string;
  try {
    const event = JSON.parse(raw);
    if (event?.metadata?.topic !== "MARKETPLACE_ACCOUNT_DELETION" ||
        !event.notification?.notificationId || !event.notification?.data) {
      return new Response(null, { status: 400 });
    }
    ({ kid, signature } = JSON.parse(Buffer.from(header, "base64").toString("utf8")));
    if (typeof kid !== "string" || !/^[a-zA-Z0-9_+=/-]{1,256}$/.test(kid) ||
        typeof signature !== "string" || !signature) return new Response(null, { status: 412 });
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const signer = await publicKey(kid);
    if (!signer || !verify(signer.digest, Buffer.from(raw), signer.key, Buffer.from(signature, "base64"))) {
      return new Response(null, { status: 412 });
    }
  } catch {
    // Allow delivery retries for temporary authentication or key service outages.
    return new Response(null, { status: 503 });
  }
  // PlayBound retains listing data only, with no eBay user accounts or identity
  // mapping. Never match an eBay username against a PlayBound user. Discard
  // the notification without logging identifiers. Replays are harmless.
  return new Response(null, { status: 204 });
}

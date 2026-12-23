import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lets someone who has just confirmed their email choose a first picture before
 * they sign in. It is not a sign-in: /api/auth/profile accepts it only for the
 * picture, and only while the account has none.
 */
const LIFETIME_MS = 60 * 60 * 1000;

function sign(payload: string): Buffer | null {
  const secret = process.env.NEXTAUTH_SECRET;
  return secret ? createHmac("sha256", secret).update("first-picture." + payload).digest() : null;
}

/** Null when no secret is configured, which just leaves the step out. */
export function issuePictureTicket(userId: string, now = Date.now()): string | null {
  const payload = `${userId}.${now + LIFETIME_MS}`;
  const signature = sign(payload);
  return signature && `${payload}.${signature.toString("hex")}`;
}

/** The account a ticket belongs to, or null if it is forged or out of date. */
export function readPictureTicket(ticket: string, now = Date.now()): string | null {
  const match = /^([a-f0-9]{24})\.(\d{13})\.([a-f0-9]{64})$/.exec(ticket);
  if (!match || Number(match[2]) < now) return null;
  const expected = sign(`${match[1]}.${match[2]}`);
  return expected && timingSafeEqual(expected, Buffer.from(match[3], "hex")) ? match[1] : null;
}

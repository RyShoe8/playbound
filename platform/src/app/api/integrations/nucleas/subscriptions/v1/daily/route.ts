import { createHash, timingSafeEqual } from "node:crypto";
import { subscriptionReport } from "@/lib/subscriptionReport/report";

export const maxDuration = 60;
const MAX_DAYS = 92;
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const hash = (value: string) => createHash("sha256").update(value).digest();
const isDate = (v: string | null): v is string =>
  !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/**
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD: daily subscription totals per product and
 * plan for Nucleas. Counts and amounts only, never a customer. It has its own
 * read-only token so revoking it touches no publishing or billing access.
 */
export async function GET(req: Request) {
  const secret = process.env.NUCLEAS_SUBSCRIPTIONS_TOKEN?.trim();
  if (!secret || secret.length < 32) return json({ error: "Subscription reporting is not configured." }, 503);
  const given = req.headers.get("authorization") ?? "";
  if (!timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) return json({ error: "Invalid token." }, 401);
  const query = new URL(req.url).searchParams;
  const from = query.get("from"), to = query.get("to");
  if (!isDate(from) || !isDate(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_DAYS)
    return json({ error: `Choose from and to dates at most ${MAX_DAYS} days apart.` }, 400);
  try {
    return json(await subscriptionReport(from, to));
  } catch (error) {
    console.error("[subscription-report]", error instanceof Error ? error.message : error);
    return json({ error: "Subscription totals are unavailable right now." }, 503);
  }
}

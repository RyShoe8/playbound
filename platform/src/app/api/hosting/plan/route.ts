import { Schema, models, model } from "mongoose";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";

const selection = z
  .object({
    selected: z
      .array(
        z.tuple([
          z.string().min(1).max(240),
          z.number().int().min(1).max(10000),
          z.number().int().min(1).max(10),
        ]),
      )
      .min(1)
      .max(10),
    timing: z.enum(["switch", "together"]),
    region: z.string().max(80),
  })
  .strict();
const Draft =
  models.HostingDraft ||
  model(
    "HostingDraft",
    new Schema({
      _id: String,
      choice: Schema.Types.Mixed,
      expires: { type: Date, expires: 0 },
    }),
  );
const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  const owner = await getFriendsUserId(req);
  if (!owner) return reply({ error: "Sign in to resume a plan." }, 401);
  await dbConnect();
  const plan = await Draft.findOne({
    _id: owner,
    expires: { $gt: new Date() },
  }).lean();
  return reply({ choice: plan?.choice ?? null });
}
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "JSON required" }, 415);
  const owner = await getFriendsUserId(req);
  if (!owner) return reply({ error: "Sign in to save a plan." }, 401);
  const parsed = selection.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return reply({ error: "Check the games and players in this plan." }, 400);
  const data = await plannerData();
  const choice = parsed.data;
  if (
    !data.online ||
    !choice.selected.every(([k]) => data.games.some((g) => g.key === k)) ||
    (choice.region && !data.plans.some((p) => p.region === choice.region))
  )
    return reply({ error: "Availability changed. Refresh your planner." }, 409);
  await dbConnect();
  await Draft.updateOne(
    { _id: owner },
    { $set: { choice, expires: new Date(Date.now() + 1800000) } },
    { upsert: true },
  );
  return reply({ ok: true });
}

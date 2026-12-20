import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import {
  requireAdminSession,
  requireAdminViewSession,
} from "@/lib/requireAdmin";
import dbConnect from "@/lib/db";
import Profile from "@/lib/models/CommunityServerProfile";
import {
  selection,
  change,
  publicSizing,
  type Review,
} from "@/lib/dedicatedHosting/sizingReview";
async function read(key: string) {
  await dbConnect();
  return Profile.findOne({ key })
    .select(
      "key sizingReviews baselineVersion serverVersion envelope lastSampleAt sampleCount",
    )
    .lean();
}
export async function GET(req: Request) {
  const { session, error } = await requireAdminViewSession();
  if (error) return error;
  const parsed = selection.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!parsed.success) return new Response(null, { status: 400 });
  const { key, os } = parsed.data;
  const profile = await read(key);
  if (!profile) return new Response(null, { status: 404 });
  const latest = profile.sizingReviews?.find((r: Review) => r.os === os);
  return Response.json(
    {
      latest,
      current: !!publicSizing(profile)[os],
      version: profile.serverVersion || null,
      baseline: profile.baselineVersion ?? 1,
      canEdit: session?.user?.role === "admin",
      observed: profile.envelope,
      count: profile.sampleCount,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
export async function POST(req: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  if (!session?.user?.id) return new Response(null, { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { key, os, revision } = parsed.data;
  const profile = await read(key);
  if (!profile) return new Response(null, { status: 404 });
  if (
    (profile.serverVersion || null) !== parsed.data.version ||
    (profile.baselineVersion ?? 1) !== parsed.data.baseline
  )
    return new Response(null, { status: 409 });
  const existing: Review[] = profile.sizingReviews ?? [];
  if ((existing.find((r) => r.os === os)?.revision ?? null) !== revision)
    return new Response(null, { status: 409 });
  const row = {
    ...parsed.data,
    revision: randomUUID(),
    date: new Date().toISOString(),
    by: session.user.id,
    version: profile.serverVersion || null,
    baseline: profile.baselineVersion ?? 1,
  };
  const history = [
    row,
    ...existing.filter((r) => r.os === os).slice(0, 9),
    ...existing.filter((r) => r.os !== os),
  ];
  const saved = await Profile.updateOne(
    {
      _id: profile._id,
      sizingReviews: profile.sizingReviews ?? { $exists: false },
      serverVersion: profile.serverVersion ?? null,
      baselineVersion: profile.baselineVersion ?? null,
    },
    { $set: { sizingReviews: history } },
    { timestamps: false },
  );
  if (!saved.modifiedCount) return new Response(null, { status: 409 });
  revalidateTag("hosting-inventory", { expire: 0 });
  return Response.json({ ok: true });
}

import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { reviewBatch } from "@/lib/publicFacts/review";
import ReleaseObservation from "@/lib/models/ReleaseObservation";
import { releaseId } from "@/lib/publicFacts/releases";
import dbConnect from "@/lib/db";
import CatalogEvidence from "@/lib/models/CatalogEvidence";
import { commandSchema, evidenceKey, subjectPath, transition, type RecordState } from "@/lib/publicFacts/evidence";
import { revalidateCatalog } from "@/lib/revalidateCatalog";

const problem = (message: string, status = 400) => Response.json({ error: message }, { status });
export async function GET(req: Request) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  const params = new URL(req.url).searchParams;
  const slug = params.get("game")?.trim();
  const page = Math.max(0, Math.min(10000, Number.parseInt(params.get("page") || "0", 10) || 0));
  const inspectQueue = params.get("queue") === "attention";
  const filter = {
    ...(inspectQueue ? { live: { $exists: true } } : {}),
    ...(slug ? { "scope.game": slug } : {}),
    ...(params.get("queue") === "pending" ? { draft: { $exists: true } } : {}),
    ...(params.get("queue") === "expired" ? { "live.expires": { $lte: new Date().toISOString().slice(0, 10) } } : {}),
  };
  await dbConnect();
  const rows = await CatalogEvidence.find(filter).select({ history: { $slice: -5 } })
    .sort({ updatedAt: -1, _id: 1 }).skip(page * 20).limit(21).lean();
  const batch = rows.slice(0,20);
  const observations = await ReleaseObservation.find({ _id: { $in: batch.map(r => releaseId(r.scope)) } })
    .select("changes").lean();
  const inspect = reviewBatch(new Date());
  const entries = await Promise.all(batch.map(async row => ({
    ...row, issue: inspectQueue ? (await inspect(row)).issue : undefined,
    changes: observations.find(o => o._id === releaseId(row.scope))?.changes.slice(-8).reverse(),
  })));
  return Response.json({ rows: inspectQueue ? entries.filter(r => r.issue) : entries, more: rows.length > 20 }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  if (!req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site") return problem("Same-site JSON required.", 403);
  const actor = session?.user?.id;
  if (!actor) return problem("A named administrator is required.", 403);
  const parsed = commandSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(parsed.error.issues[0].message);
  const cmd = parsed.data;
  const { scope, revision, action } = cmd;
  const key = evidenceKey(scope);
  await dbConnect();
  const previous = await CatalogEvidence.findById(key).select("-history").lean();
  const now = new Date();
  let next: RecordState;
  try {
    next = transition(previous, cmd, actor, now);
  } catch (err) {
    return problem(err instanceof Error ? err.message : "Review failed.", 409);
  }
  if (action === "approve" && next.live) {
    const result = await reviewBatch(now)(next);
    if (result.issue) return problem(result.issue);
    next.live.context = result.context;
  }
  const history = { at: now, action, actor, revision: next.revision,
    reason: cmd.action === "submit" ? "" : cmd.reason,
    previous: action === "approve" || action === "retract" ? previous?.live : undefined };
  const unset = { ...(!next.live && { live: 1 }), ...(!next.draft && { draft: 1 }) };
  try {
    const result = await CatalogEvidence.updateOne({ _id: key, revision }, {
      $set: { scope, revision: next.revision, updatedAt: now,
        ...(next.live && { live: next.live }), ...(next.draft && { draft: next.draft }) },
      $unset: unset,
      $push: { history: { $each: [history], $slice: -100 } },
    }, { upsert: revision === 0, setDefaultsOnInsert: false });
    if (!result.modifiedCount && !result.upsertedCount) return problem("Revision changed. Reload the queue.", 409);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return problem("Another editor created this entry.", 409);
    throw err;
  }
  if (action === "approve" || action === "retract") {
    revalidateCatalog([scope.game]);
    revalidateTag("editions", { expire: 0 });
    revalidateTag("mods", { expire: 0 });
    revalidatePath(subjectPath(scope));
    revalidatePath(`/games/${scope.game}/${scope.topic}`);
    revalidatePath(`/games/${scope.game}/markdown`);
    revalidatePath("/sitemaps/games.xml");
  }
  return Response.json({ revision: next.revision });
}

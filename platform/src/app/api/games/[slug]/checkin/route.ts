import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { getPresenceViewer } from "@/lib/presenceAuth";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { activeCheckins, checkinChange, hasCheckins, hasInternalCheckins } from "@/lib/gameCheckins";

type Context = { params: Promise<{ slug: string }> };
type Row = { _id: string; slug: string; expiresAt: Date };
let indexes: Promise<unknown> | undefined;

async function handle(req: Request, context: Context) {
  const { slug } = await context.params;
  if (!hasCheckins(slug)) return new Response(null, { status: 404 });
  const writing = req.method === "POST";
  if (writing && (req.headers.get("origin") !== new URL(req.url).origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")) {
    return new Response(null, { status: 403 });
  }
  const viewer = await getPresenceViewer(req);
  const user = viewer?.id;
  if (writing && !user) return new Response(null, { status: 401 });
  const db = await dbConnect();
  const internal = new URL(req.url).searchParams.get("scope") === "admin";
  if (internal && (!viewer?.adminSession || !user)) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const allowed = internal ? ["draft", "watchlist", "playtest"] : viewer?.includeTesting ? ["published", "testing", "ready"] : ["published"];
  const game = await CatalogGame.findOne({ slug, status: { $in: allowed } }).select("status").lean();
  if (!game || !game.status || !allowed.includes(game.status) || (internal && !hasInternalCheckins(slug, game.status))) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  // Preview traffic must never appear publicly, even during a release.
  const preview = game.status !== "published";
  const scope = internal ? "admin:" + slug : preview ? "preview:" + slug : slug;
  const identity = internal && user ? "admin:" + user : preview && user ? "preview:" + user : user;
  const rows = db.connection.collection<Row>("gamecheckins");
  const now = new Date();
  if (writing && user && identity) {
    const action = (await req.json().catch(() => null))?.action;
    if (action !== "start" && action !== "stop") return new Response(null, { status: 400 });
    const change = checkinChange(identity, scope, now);
    if (action === "stop") {
      await rows.deleteOne(change.removal);
    } else {
      const limit = await checkRateLimit("game-checkin:" + user, { max: 10, windowMs: 60_000 });
      if (!limit.ok) return new Response(null, { status: 429 });
      // Production has autoIndex off. Provision before accepting any entries.
      indexes ??= Promise.all([
        rows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        rows.createIndex({ slug: 1, expiresAt: 1 }),
      ]).catch(error => { indexes = undefined; throw error; });
      await indexes;
      await rows.updateOne(change.identity, { $set: change.data }, { upsert: true });
    }
  }
  const filter = activeCheckins(scope, now);
  const [count, own] = await Promise.all([
    rows.countDocuments(filter),
    identity ? rows.findOne({ ...filter, _id: identity }) : null,
  ]);
  return NextResponse.json({ count, ...(preview ? { preview: true } : {}), signedIn: !!user, until: own?.expiresAt.getTime() ?? null },
    { headers: { "Cache-Control": "private, no-store" } });
}

export { handle as GET, handle as POST };

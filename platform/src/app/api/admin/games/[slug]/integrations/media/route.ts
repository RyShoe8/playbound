import { createHash } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { invalidateCatalogIntegrations } from "@/lib/integrations/overlay";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { reviewedSource } from "@/lib/artwork/reviewedMedia";
import { activeLayout, editionIdentity, eligibleShots, layoutFor, safeImage, type MediaLayout } from "@/lib/artwork/selection";

type Context = { params: Promise<{ slug: string }> };
const editionId = z.string().regex(/^[0-9a-f]{24}$/i);
const request = z.object({
  editionId: editionId.optional(),
  revision: z.string().length(64),
  change: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("select"), wide: z.number().int().min(-1), poster: z.number().int().min(-1) }),
    z.object({ kind: z.literal("undo") }),
    z.object({ kind: z.literal("keep"), card: z.string().max(500) }),
  ]),
}).strict();

type RecordMedia = Parameters<typeof editionIdentity>[0] & {
  _id: unknown; slug: string; title?: string; name?: string; steamAppId?: string;
  website?: string; githubRepo?: string; branding?: { heroImage?: string; screenshots?: string[] };
  coverImage?: string; screenshots?: string[]; mediaLayout?: MediaLayout;
  mediaUndo?: { previous?: MediaLayout }; updatedAt?: Date; status?: string; visibility?: string;
};

async function read(slug: string, id?: string) {
  await dbConnect();
  const doc = id
    ? await Edition.findOne({ _id: id, gameSlug: slug, suppressesSeed: { $ne: true } })
      .select("gameSlug name slug branding links.github links.website installConfig.steam.appId status visibility updatedAt mediaLayout mediaUndo").lean<RecordMedia>()
    : await CatalogGame.findOne({ slug })
      .select("title slug steamAppId githubRepo website coverImage screenshots status updatedAt mediaLayout mediaUndo").lean<RecordMedia>();
  if (!doc) return;
  const src = reviewedSource({
    title: (id ? doc.name : doc.title) || "",
    ...(id ? editionIdentity(doc) : { product: doc.steamAppId || doc.githubRepo || doc.website || "" }),
    cover: id ? doc.branding?.heroImage : doc.coverImage,
    shots: id ? doc.branding?.screenshots : doc.screenshots,
  }, { slug: doc.slug, id: id && String(doc._id), status: doc.status, visibility: doc.visibility });
  const shots = eligibleShots(src);
  const layout = activeLayout(doc.mediaLayout, src);
  const revision = createHash("sha256").update(JSON.stringify([slug, doc, src])).digest("hex");
  return { src, doc, preview: {
    shots, revision, wide: shots.indexOf(layout?.wide || ""), poster: shots.indexOf(layout?.poster || ""),
    undo: !!doc.mediaUndo && (!doc.mediaUndo.previous || !!activeLayout(doc.mediaUndo.previous, src)),
  } };
}
const problem = (error: string, status: number) => NextResponse.json({ error }, { status });
const stale = () => problem("Media changed. Reopen this selection before saving.", 409);

export async function GET(req: Request, { params }: Context) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  const id = new URL(req.url).searchParams.get("editionId");
  if (id !== null && !editionId.safeParse(id).success) return problem("Invalid edition", 400);
  const result = await read((await params).slug, id ?? undefined);
  return result ? NextResponse.json(result.preview, { headers: { "Cache-Control": "private, no-store" } })
    : problem("No editable catalog record", 404);
}

// This is an explicit admin edit, never a Game integrator or bulk write.
// Accept indices only. Neither an external URL nor an unrelated slug can be supplied.
export async function PATCH(req: Request, { params }: Context) {
  const { error } = await requireAdminSession();
  if (error) return error;
  const parsed = request.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem("Invalid media selection", 400);
  const { slug } = await params;
  const { editionId: id, change, revision } = parsed.data;
  const result = await read(slug, id);
  if (!result) return problem("No editable catalog record", 404);
  const { doc, preview, src } = result;
  if (preview.revision !== revision) return stale();
  if (id && doc.slug === "official") return problem("Edit the base game instead", 400);
  let layout;
  if (change.kind === "undo") {
    if (!preview.undo) return stale();
    layout = doc.mediaUndo?.previous ?? null;
  } else {
    if (change.kind === "keep") {
      if (!id || !safeImage(change.card)) return problem("Invalid shared card", 400);
      layout = { ...layoutFor(src), ...activeLayout(doc.mediaLayout, src), shared: change.card };
    } else {
      if (change.wide >= preview.shots.length || change.poster >= preview.shots.length)
        return problem("Select a current gallery image", 400);
      layout = layoutFor(src, preview.shots[change.wide], preview.shots[change.poster]);
    }
  }
  const set = { mediaLayout: layout, mediaUndo: change.kind === "undo" ? null : { previous: doc.mediaLayout ?? null } };
  const guard = { _id: doc._id, slug: doc.slug, status: doc.status, updatedAt: doc.updatedAt ?? null, mediaLayout: doc.mediaLayout ?? null };
  const write = id
    ? await Edition.updateOne({ ...guard, gameSlug: slug, "branding.screenshots": doc.branding?.screenshots ?? null,
        "branding.heroImage": doc.branding?.heroImage ?? null, name: src.title }, { $set: set })
    : await CatalogGame.updateOne({ ...guard, screenshots: doc.screenshots ?? null, coverImage: doc.coverImage ?? null,
        title: src.title }, { $set: { ...set, adminUpdatedAt: new Date() } });
  if (!write.matchedCount) return stale();
  invalidateCatalogIntegrations();
  revalidateCatalog([slug]);
  revalidateTag("editions", { expire: 0 });
  return NextResponse.json({ ok: true });
}

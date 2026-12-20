import { notifyGamePublished } from "@/lib/nucleasGamePublished";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { notifyGameAssigned, resolveGameOwnerUserId } from "@/lib/gameOwnerAssignment";
import { developersBySlug } from "@/lib/data";
import { ensureDeveloperExists } from "@/lib/developers";
import { gamePayloadSchema, withDefaultArt, withDefaultLauncherInstall } from "@/lib/gamePayload";
import { withSyncedPublished } from "@/lib/catalogStatus";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { listAllGames } from "@/lib/catalog";
import {
  ensureDerivedGameFields,
  editorialReadiness,
  publishBlockedMessage,
} from "@/lib/enrich";
import { requestDiscordProvision, hasPlayboundDiscordChannel } from "@/lib/discordProvision";
import { queueGameAnnouncement, deliverGameAnnouncement } from "@/lib/discordGameAnnouncement";
import { firstZodErrorMessage } from "@/lib/zodError";

export const maxDuration = 180;

// The admin editor loads the full stored record while the list API returns a
// compact projection. Keep this explicit draft-audit view read-only so a
// catalog wave can compare every proposed field with the database value.
const DRAFT_AUDIT_FIELDS = [
  "slug", "title", "status", "published", "tagline", "description", "developerSlug", "developerName",
  "genres", "tags", "aliases", "license", "engine", "releaseYear", "sizeMB", "platforms", "features",
  "hasControllerSupport", "hasFlightstickSupport", "maxPlayers", "launchMethods",
  "browserPlayable", "steamDeck", "website", "steamAppId", "androidStoreUrl", "iosStoreUrl",
  "githubRepo", "access", "art", "coverImage", "screenshots", "videos", "systemRequirements",
  "hardwareRequirements", "qualityBar", "verdictHighlight", "longDescription", "whyWePickedIt",
  "thatOneThing", "installSteps", "firstPlaySteps", "multiplayerGamingSteps",
  "faq", "bestFor", "notFor", "comparableTo", "soundtrack", "controls", "launcherInstall",
  "communityLinks",
].join(" ");

export async function GET(req: Request) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  if (new URL(req.url).searchParams.get("audit") === "drafts") {
    await dbConnect();
    const games = await CatalogGame.find({
      $or: [
        { status: "draft" },
        { status: { $exists: false }, published: { $ne: true } },
      ],
    })
      .select(DRAFT_AUDIT_FIELDS)
      .sort({ title: 1 })
      .lean();
    return NextResponse.json({ games }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const games = await listAllGames();
  return NextResponse.json({ games });
}

export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const raw = await req.json();
    const forcePublish = Boolean(
      raw && typeof raw === "object" && "forcePublish" in raw && (raw as { forcePublish?: unknown }).forcePublish
    );
    const body = withSyncedPublished(
      ensureDerivedGameFields(
        withDefaultLauncherInstall(withDefaultArt(gamePayloadSchema.parse(raw)))
      )
    );

    if (body.status === "published") {
      const readiness = editorialReadiness(body);
      if (!readiness.ready && !forcePublish) {
        return NextResponse.json(
          { error: publishBlockedMessage("game", readiness.missing), readiness },
          { status: 422 }
        );
      }
    }

    await dbConnect();

    const ownerUserId = await resolveGameOwnerUserId(body.ownerUserId);
    if (body.ownerUserId && !ownerUserId) {
      return NextResponse.json({ error: "No user with that username, email, or ID" }, { status: 422 });
    }

    const exists = await CatalogGame.findOne({ slug: body.slug }).lean();
    if (exists) {
      return NextResponse.json({ error: "Slug already exists" }, { status: 409 });
    }

    let developerSlug = body.developerSlug;
    let developerName = body.developerName;
    if (developerSlug) {
      const dev = await ensureDeveloperExists(developerSlug, developerName);
      developerSlug = dev.slug;
      developerName = dev.name;
    } else {
      developerName = developerName || developersBySlug.get(developerSlug)?.name || null;
    }

    if (body.gameOfWeek) {
      await CatalogGame.updateMany({ gameOfWeek: true }, { $set: { gameOfWeek: false } });
    }

    const doc = await CatalogGame.create({
      ...body,
      publishedAt: body.status === "published" ? new Date() : null,
      developerSlug,
      developerName,
      steamAppId: body.steamAppId || null,
      githubRepo: body.githubRepo || null,
      coverImage: body.coverImage || null,
      screenshots: body.screenshots ?? [],
      launcherInstall: body.launcherInstall || null,
      serverLobbyAuth: body.serverLobbyAuth || null,
      submissionId: body.submissionId || null,
      managedBy: body.managedBy || "admin",
      ownerUserId,
      adminUpdatedAt: new Date(),
    });
    const assignmentEmailSent = ownerUserId ? await notifyGameAssigned(ownerUserId, doc.title, doc.slug) : null;

    const isPublished = doc.status === "published" || Boolean(doc.published);
    if (isPublished) {
      notifyGamePublished();
      await queueGameAnnouncement(doc.slug, new Date(doc.publishedAt ?? Date.now()));
    }
    if (isPublished && !hasPlayboundDiscordChannel(doc)) {
      await requestDiscordProvision(doc.slug);
    }
    if (isPublished) {
      await deliverGameAnnouncement(doc.slug);
    }

    revalidateCatalog([doc.slug]);
    revalidateTag("developers", { expire: 0 });
    return NextResponse.json({ success: true, slug: doc.slug, ...(assignmentEmailSent !== null ? { assignmentEmailSent } : {}) }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    }
    console.error("Admin create game error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

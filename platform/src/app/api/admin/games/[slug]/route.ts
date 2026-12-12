import { notifyGamePublished } from "@/lib/nucleasGamePublished";
import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { isNewGameAssignment, notifyGameAssigned, resolveGameOwnerUserId } from "@/lib/gameOwnerAssignment";
import { developersBySlug } from "@/lib/data";
import { ensureDeveloperExists } from "@/lib/developers";
import { gamePayloadSchema, withDefaultArt, withDefaultLauncherInstall } from "@/lib/gamePayload";
import { normalizeStatus, withSyncedPublished } from "@/lib/catalogStatus";
import { requireAdminSession } from "@/lib/requireAdmin";
import {
  ensureDerivedGameFields,
  editorialReadiness,
  publishBlockedMessage,
} from "@/lib/enrich";
import { requestDiscordProvision, hasPlayboundDiscordChannel } from "@/lib/discordProvision";
import { queueGameAnnouncement, deliverGameAnnouncement } from "@/lib/discordGameAnnouncement";
import {
  cascadeGameSlugRename,
  staticReferenceWarning,
  type SlugRenameReport,
} from "@/lib/renameGameSlug";
import { firstZodErrorMessage } from "@/lib/zodError";

export const maxDuration = 180;

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const { slug } = await params;
    const raw = await req.json();
    const forcePublish = Boolean(
      raw && typeof raw === "object" && "forcePublish" in raw && (raw as { forcePublish?: unknown }).forcePublish
    );
    const body = withSyncedPublished(
      ensureDerivedGameFields(
        withDefaultLauncherInstall(withDefaultArt(gamePayloadSchema.parse(raw)))
      )
    );

    // Drafts/testing save freely; publishing requires editorial fields unless forced.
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

    // Resolve before any catalog writes, including the Game of the Week flag.
    // A username/email is useful in this field but cannot be stored in an
    // ObjectId column; a missing account must not become a server error.
    const ownerUserId = await resolveGameOwnerUserId(body.ownerUserId);
    if (body.ownerUserId && !ownerUserId) {
      return NextResponse.json({ error: "No user with that username, email, or ID" }, { status: 422 });
    }

    const isRename = body.slug !== slug;

    if (isRename) {
      // Reject a collision with a live slug *or* with any slug already retired
      // by another game, since those still resolve via redirect.
      const clash = await CatalogGame.findOne({
        $or: [{ slug: body.slug }, { previousSlugs: body.slug }],
      }).lean();
      if (clash) {
        return NextResponse.json({ error: "New slug already exists" }, { status: 409 });
      }
    }

    if (body.gameOfWeek) {
      await CatalogGame.updateMany(
        { gameOfWeek: true, slug: { $ne: slug } },
        { $set: { gameOfWeek: false } }
      );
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

    const previous = await CatalogGame.findOne({ slug })
      .select("published publishedAt status communityLinks ownerUserId")
      .lean();
    const wasPublished = previous ? normalizeStatus(previous) === "published" : false;
    let publishedAt = (previous as { publishedAt?: Date | null })?.publishedAt;
    if (body.status === "published" && (!publishedAt || !wasPublished)) {
      publishedAt = new Date();
    }

    // Older admin tools PATCH without a soundtrack key; leave the stored one alone then.
    const { soundtrack, ...bodyWithoutSoundtrack } = body;
    const keepsSoundtrack = Boolean(raw && typeof raw === "object" && "soundtrack" in raw);
    let doc = await CatalogGame.findOneAndUpdate(
      { slug },
      {
        $set: {
          ...bodyWithoutSoundtrack,
          ...(keepsSoundtrack ? { soundtrack } : {}),
          developerSlug,
          developerName,
          publishedAt: body.status === "published" ? (publishedAt ?? new Date()) : null,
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
        },
        // Retain the old slug so its indexed URLs keep resolving.
        ...(isRename ? { $addToSet: { previousSlugs: slug } } : {}),
      },
      { returnDocument: "after" }
    );

    if (!doc) {
      const created = await CatalogGame.create({
        ...body,
        publishedAt: body.status === "published" ? (publishedAt ?? new Date()) : null,
        steamAppId: body.steamAppId || null,
        githubRepo: body.githubRepo || null,
        coverImage: body.coverImage || null,
        screenshots: body.screenshots ?? [],
        launcherInstall: body.launcherInstall || null,
        serverLobbyAuth: body.serverLobbyAuth || null,
        developerName,
        submissionId: body.submissionId || null,
        managedBy: body.managedBy || "admin",
        ownerUserId,
        adminUpdatedAt: new Date(),
      });
      doc = created;
    }

    const assignmentEmailSent = isNewGameAssignment(previous?.ownerUserId, ownerUserId)
      ? await notifyGameAssigned(ownerUserId!, doc.title, doc.slug)
      : null;

    // Slugs are foreign keys by value, so the rename has to be carried across
    // libraries, reviews, guides, discussions, mods and events by hand.
    let renamed: SlugRenameReport | undefined;
    let renameWarning: string | undefined;
    if (isRename) {
      renamed = await cascadeGameSlugRename(slug, doc.slug);
      renameWarning = staticReferenceWarning(slug);
    }

    const isPublished = doc.status === "published" || Boolean(doc.published);
    if (isPublished && !wasPublished) {
      notifyGamePublished();
      await queueGameAnnouncement(doc.slug, new Date(doc.publishedAt ?? Date.now()));
    }
    if (isPublished && !hasPlayboundDiscordChannel(doc)) {
      await requestDiscordProvision(doc.slug);
    }
    if (isPublished && !wasPublished) {
      await deliverGameAnnouncement(doc.slug);
    }

    revalidateCatalog([slug, doc.slug]);
    revalidateTag("developers", { expire: 0 });
    return NextResponse.json({
      success: true,
      slug: doc.slug,
      ...(assignmentEmailSent !== null ? { assignmentEmailSent } : {}),
      ...(isRename ? { renamedFrom: slug, renamed, renameWarning } : {}),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    }
    console.error("Admin update game error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const { slug } = await params;
    await dbConnect();
    const doc = await CatalogGame.findOneAndDelete({ slug });
    revalidateCatalog([slug]);
    return NextResponse.json({ success: true, deleted: Boolean(doc) });
  } catch (err) {
    console.error("Admin delete game error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

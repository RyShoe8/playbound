import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import LibraryEntry from "@/lib/models/LibraryEntry";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import { resolveGameForSync } from "@/lib/catalog";
import { getMod } from "@/lib/mods";
import { userFromLauncherBearer } from "@/lib/library";
import { saveEvent } from "@/lib/telemetry/server/saveEvent";
import { trackServerEvent } from "@/lib/telemetry/server/trackServerEvent";
import { removeLibraryModsForGame, revalidateLibraryPages } from "@/lib/libraryCascade";
import { editionVersionKey } from "@/lib/library/installedEditions";

const syncSchema = z.object({
  kind: z.enum(["game", "mod"]).optional().default("game"),
  slug: z.string().min(1).max(80),
  baseGameSlug: z.string().min(1).max(80).optional(),
  action: z.enum(["install", "uninstall"]),
  version: z.string().max(80).optional(),
  platform: z.enum(["win32", "darwin", "linux"]).optional(),
  installationId: z.string().uuid().optional(),
  editionSlug: z.string().max(80).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await userFromLauncherBearer(req);
    if (!user) {
      return NextResponse.json({ error: "Invalid or missing launcher token" }, { status: 401 });
    }

    const body = syncSchema.parse(await req.json());
    await dbConnect();
    const now = new Date();

    if (body.kind === "mod") {
      if (!body.baseGameSlug) {
        return NextResponse.json({ error: "baseGameSlug required for mods" }, { status: 400 });
      }
      const mod = await getMod(body.slug);
      if (!mod || mod.baseGameSlug !== body.baseGameSlug) {
        return NextResponse.json({ error: "Unknown mod" }, { status: 404 });
      }

      if (body.action === "install") {
        // returnDocument: 'before' returns prior doc (null on insert) so we only telemetry first installs
        const prev = await LibraryModEntry.findOneAndUpdate(
          { userId: user._id, modSlug: body.slug },
          {
            $set: {
              installed: true,
              baseGameSlug: body.baseGameSlug,
              version: body.version || undefined,
              installedAt: now,
              updatedAt: now,
            },
            $setOnInsert: {
              userId: user._id,
              modSlug: body.slug,
            },
          },
          { upsert: true, returnDocument: "before" }
        );
        // Acknowledgement is written only after telemetry succeeds, so a
        // retry repairs a missing event without writing on every startup.
        if (!prev || !prev.installed || (body.installationId && prev.telemetryAcknowledgedId !== body.installationId)) {
          await saveEvent({
            event: "mod_installed",
            properties: {
              modSlug: body.slug,
              baseGameSlug: body.baseGameSlug,
              source: "launcher",
              platform: body.platform,
              installMethod: "launcher",
              version: body.version,
              installationId: body.installationId,
            },
            userId: String(user._id),
            timestamp: now.toISOString(),
            userAgent: req.headers.get("user-agent"),
          });
          if (body.installationId) {
            await LibraryModEntry.updateOne(
              { userId: user._id, modSlug: body.slug },
              { $set: { telemetryAcknowledgedId: body.installationId } }
            );
          }
        }
        return NextResponse.json({
          success: true,
          kind: "mod",
          modSlug: body.slug,
          baseGameSlug: body.baseGameSlug,
          installed: true,
        });
      }

      await LibraryModEntry.deleteOne({ userId: user._id, modSlug: body.slug });
      revalidateLibraryPages(body.baseGameSlug, body.slug);
      return NextResponse.json({ success: true, kind: "mod", deleted: true });
    }

    if (body.action === "install") {
      const game = await resolveGameForSync(body.slug);
      if (!game) {
        return NextResponse.json({ error: "Unknown game" }, { status: 404 });
      }

      const entry = await LibraryEntry.findOneAndUpdate(
        // The launcher only runs on desktop, so its installs are always the
        // desktop copy — and must not collide with the same game installed
        // from a phone's app store.
        { userId: user._id, gameSlug: body.slug, platform: "desktop" },
        {
          $set: {
            installed: true,
            version: body.version || undefined,
            ...(body.editionSlug !== undefined
              ? { editionSlug: body.editionSlug || null }
              : {}),
            installedAt: now,
            updatedAt: now,
          },
          /*
           * Incremental, unlike the batch route: this reports one edition
           * finishing, and says nothing about the others already on disk, so
           * it adds rather than replaces.
           */
          ...(body.editionSlug
            ? { $addToSet: { installedEditions: body.editionSlug } }
            : {}),
          $setOnInsert: {
            userId: user._id,
            gameSlug: body.slug,
            platform: "desktop",
            source: "launcher",
            saved: false,
            addedAt: now,
          },
        },
        { upsert: true, returnDocument: "after" }
      );
      if (body.version && body.editionSlug !== undefined) {
        // Replace this edition's version, leaving the others' alone.
        const editionSlug = editionVersionKey(body.editionSlug);
        const filter = { userId: user._id, gameSlug: body.slug, platform: "desktop" };
        const updated = await LibraryEntry.updateOne(
          { ...filter, "editionVersions.editionSlug": editionSlug },
          { $set: { "editionVersions.$.version": body.version } }
        );
        if (updated.matchedCount === 0) {
          await LibraryEntry.updateOne(filter, { $push: { editionVersions: { editionSlug, version: body.version } } });
        }
      }
      void trackServerEvent({
        event: "game_installed",
        properties: {
          gameSlug: body.slug,
          installMethod: "launcher",
          source: "launcher",
          gameTitle: game.title,
          editionSlug: body.editionSlug,
          platform: body.platform,
          version: body.version,
        },
        userId: String(user._id),
        timestamp: now.toISOString(),
        userAgent: req.headers.get("user-agent"),
      }).catch(() => undefined);
      return NextResponse.json({
        success: true,
        gameSlug: entry.gameSlug,
        installed: true,
        saved: false,
      });
    }

    // Uninstalling via the launcher removes the desktop copy. Legacy
    // entries have no platform and are desktop by definition, so they must
    // match too or they become unremovable. Also matches custom- prefixes.
    const cleanSlug = body.slug.replace(/^custom-/, "");
    const slugFilter = body.slug.startsWith("custom-")
      ? { $in: [body.slug, cleanSlug] }
      : { $in: [body.slug, `custom-${body.slug}`] };

    const entry = await LibraryEntry.findOne({
      userId: user._id,
      gameSlug: slugFilter,
      $or: [{ platform: "desktop" }, { platform: { $exists: false } }, { platform: null }],
    });
    if (!entry) {
      await removeLibraryModsForGame(String(user._id), body.slug);
      await removeLibraryModsForGame(String(user._id), cleanSlug);
      revalidateLibraryPages(body.slug);
      revalidateLibraryPages(cleanSlug);
      return NextResponse.json({ success: true, deleted: false });
    }

    /*
     * Removing one edition is not removing the game.
     *
     * Previously any uninstall deleted the whole row, so dropping a PlayBound
     * edition also threw away the official build still sitting on disk — and
     * the player then read as not owning a game they could still launch.
     */
    if (body.editionSlug) {
      const remaining = (entry.installedEditions || []).filter(
        (slug: string) => slug !== body.editionSlug
      );
      if (remaining.length > 0) {
        entry.installedEditions = remaining;
        // Hand the default to a build that is actually still installed.
        if (entry.editionSlug === body.editionSlug) entry.editionSlug = remaining[0];
        entry.updatedAt = now;
        await entry.save();
        revalidateLibraryPages(body.slug);
        revalidateLibraryPages(cleanSlug);
        return NextResponse.json({
          success: true,
          deleted: false,
          installedEditions: remaining,
        });
      }
    }

    await LibraryEntry.deleteMany({
      userId: user._id,
      gameSlug: slugFilter,
      $or: [{ platform: "desktop" }, { platform: { $exists: false } }, { platform: null }],
    });
    await removeLibraryModsForGame(String(user._id), body.slug);
    await removeLibraryModsForGame(String(user._id), cleanSlug);
    revalidateLibraryPages(body.slug);
    revalidateLibraryPages(cleanSlug);
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Library sync error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

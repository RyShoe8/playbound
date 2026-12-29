import { ownedSources } from "@/lib/library/ownedSources";
import { isBaseEditionSlug } from "@/lib/playTogether/editionMatch";
import {exclusiveLibrary} from "@/lib/multiPass/access";
import {membership} from "@/lib/multiPass/store";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { gamesFor, getGame } from "@/lib/catalog";
import { getEditionBySlug } from "@/lib/editions";
import { userFromLauncherBearer, type LibraryEntryDTO } from "@/lib/library";
import { trackServerEvent } from "@/lib/telemetry/server/trackServerEvent";
import { libraryDeleteAllPlatforms, platformFromRequest } from "@/lib/libraryPlatform";
import { buildLibraryUnionEntries } from "@/lib/libraryUnion";
import { removeLibraryModsForGame, revalidateLibraryPages } from "@/lib/libraryCascade";

function toDto(entry: {
  gameSlug: string;
  saved: boolean;
  installed: boolean;
  ownedElsewhere?: boolean;
  version?: string | null;
  installedAt?: string | null;
  addedAt?: string;
}): LibraryEntryDTO {
  return {
    gameSlug: entry.gameSlug,
    saved: entry.saved,
    installed: entry.installed,
    ownedElsewhere: Boolean(entry.ownedElsewhere),
    version: entry.version ?? null,
    installedAt: entry.installedAt ?? null,
    addedAt: entry.addedAt ?? new Date(0).toISOString(),
  };
}

function docToDto(doc: {
  gameSlug: string;
  saved?: boolean;
  installed: boolean;
  version?: string | null;
  installedAt?: Date | null;
  addedAt: Date;
}): LibraryEntryDTO {
  return {
    gameSlug: doc.gameSlug,
    saved: Boolean(doc.saved) && !doc.installed,
    installed: Boolean(doc.installed),
    version: doc.version ?? null,
    installedAt: doc.installedAt ? new Date(doc.installedAt).toISOString() : null,
    addedAt: new Date(doc.addedAt).toISOString(),
  };
}

/**
 * The signed-in user, from a site session or, for the desktop launcher, its
 * bearer token. The launcher has no cookie session, so without the bearer it
 * could neither read the account library nor add a game to it.
 */
async function libraryUserId(req: Request): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (session?.user?.id) return String(session.user.id);
  if (!/^Bearer\s/i.test(req.headers.get("authorization") || "")) return null;
  const user = await userFromLauncherBearer(req);
  return user ? String(user._id) : null;
}

export async function GET(req: Request) {
  const userId = await libraryUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    await dbConnect();
    const platform = platformFromRequest(req);

    const all = await LibraryEntry.find({
      userId: userId,
      $or: [{ installed: true }, { saved: true }, { "savedEditions.0": { $exists: true } }],
    })
      .sort({ updatedAt: -1 })
      .lean();

    // Editions added without installing, by game, so the launcher can show
    // "In Library" on an edition page the same way the site does.
    const savedEditionsByGame: Record<string, string[]> = {};
    const installedEditionsByGame = new Map<string, Set<string>>();
    for (const r of all) {
      // Base ownership alone says nothing about an alternate build.
      if (r.installed && r.source !== "store_redirect") {
        const named = new Set([...(r.installedEditions || []), r.editionSlug].filter(Boolean).map(String));
        if (named.size) {
          const slug = String(r.gameSlug);
          installedEditionsByGame.set(slug, new Set([...(installedEditionsByGame.get(slug) || []), ...named]));
        }
      }
      const saved = Array.isArray(r.savedEditions) ? r.savedEditions.map(String) : [];
      if (!saved.length) continue;
      const key = String(r.gameSlug);
      savedEditionsByGame[key] = [...new Set([...(savedEditionsByGame[key] || []), ...saved])];
    }

    // Account ownership travels with the user. A saved link or store redirect
    // alone is never evidence that an installation was completed.
    const scope = new URL(req.url).searchParams.get("scope");
    if (scope === "editions") {
      // A named standalone build, a bookmark and a store redirect are not base installs.
      const bases = new Set<string>();
      for (const row of all) {
        if (!row.installed || row.source === "store_redirect") continue;
        const builds = [row.editionSlug, ...(row.installedEditions || []),
          ...(row.editionVersions || []).map((v: { editionSlug: string }) => v.editionSlug)].filter(Boolean);
        if (!builds.length || builds.some(key => key === "base" || isBaseEditionSlug(key))) {
          bases.add(String(row.gameSlug));
        }
      }
      // Match existing store snapshots without triggering a store sync on a filter click.
      const [stores, devices] = await Promise.all([
        ownedSources(userId, false),
        ImportedDeviceLibrary.find({ userId }).select("games").lean<{ games: { slug: string }[] }[]>(),
      ]);
      for (const library of stores.libraries) {
        for (const game of library.games) if (game.catalogSlug) bases.add(game.catalogSlug);
      }
      for (const device of devices) for (const game of device.games) bases.add(game.slug);
      return NextResponse.json({
        entries: [...bases].map(gameSlug => ({ gameSlug, baseOwned: true })),
        savedEditionsByGame,
        installedEditionsByGame: Object.fromEntries([...installedEditionsByGame].map(([slug, builds]) => [slug, [...builds]])),
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const confirmed = new Set(all.filter(row => row.installed && row.source !== "store_redirect").map(row => String(row.gameSlug)));
    const accountScope = scope === "account";
    const candidateSlugs = [...new Set(all.map((r) => String(r.gameSlug)))];
    const catalogGames = await gamesFor(candidateSlugs, { includeUnpublished: true });
    const gamesBySlug = new Map(catalogGames.map((g) => [g.slug, g]));

    const { entries, hiddenElsewhereCount } = buildLibraryUnionEntries(
      all.filter((r) => r.installed || r.saved).map((r) => ({
        gameSlug: String(r.gameSlug),
        platform: r.platform as string | undefined,
        installed: Boolean(r.installed) && (!accountScope || r.source !== "store_redirect"),
        saved: Boolean(r.saved),
      })),
      gamesBySlug,
      platform,
      accountScope ? "account" : "playable"
    );

    const addedBySlug = new Map(
      all.map((r) => [String(r.gameSlug), new Date(r.addedAt).toISOString()])
    );

    const included=platform==="desktop"?(await exclusiveLibrary(userId,(await membership(userId)).active)).filter(g=>g.included):[];
    const currentDevice = req.headers.get("x-playbound-device");
    const devices = await ImportedDeviceLibrary.find({ userId, ...(currentDevice ? {deviceId:{$ne:currentDevice}} : {}) }).select("games").lean<{games:{slug:string;title:string}[]}[]>();
    const imports = new Map(devices.flatMap(device => device.games.map(game => [game.slug,game] as const)));
    return NextResponse.json({
      entries: [...included.filter(g=>!imports.has(g.slug)&&!entries.some(e=>e.gameSlug===g.slug)).map(g=>({
        ...toDto({gameSlug:g.slug,saved:true,installed:false}),title:g.title,multiPassExclusive:true
      })),...entries.filter(e => !imports.has(e.gameSlug)).map((e) => ({
        ...toDto({
          ...e,
          addedAt: addedBySlug.get(e.gameSlug),
        }),
        ...(accountScope ? { owned: confirmed.has(e.gameSlug), title: gamesBySlug.get(e.gameSlug)?.title } : {}),
      })), ...[...imports.values()].map(game => ({...toDto({gameSlug:game.slug,installed:false,saved:true,ownedElsewhere:true}),title:game.title,...(accountScope ? {owned:true} : {})}))],
      savedEditionsByGame,
      installedEditionsByGame: Object.fromEntries(Array.from(installedEditionsByGame, ([slug, builds]) => [slug, [...builds]])),
      platform,
      hiddenElsewhereCount,
      otherPlatforms: { count: hiddenElsewhereCount },
    });
  } catch (error) {
    console.error("Library list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const addSchema = z.object({
  slug: z.string().min(1).max(80),
  /** install = claim as owned; save = keep for later (e.g. wrong device). */
  intent: z.enum(["install", "save"]).optional().default("install"),
  /**
   * How the claim arose. `store_redirect` means we sent the user to an app
   * store and are assuming they followed through — we never find out for
   * certain, so it is recorded as a weaker signal than a launcher install.
   */
  source: z.enum(["store_redirect", "browser", "manual"]).optional().default("manual"),
  /**
   * Add one edition of the game to the library without installing it. Recorded
   * in `savedEditions`, which launcher sync never rewrites.
   */
  editionSlug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9-]*$/i)
    .optional(),
});

/** Manually claim a catalog game as owned, or save for later on another device. */
export async function POST(req: Request) {
  const userId = await libraryUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    const { slug, intent, source, editionSlug } = addSchema.parse(await req.json());
    // Allow claiming testing/CMS drafts the user can already open (admins/testers).
    const game = await getGame(slug, { includeUnpublished: true });
    if (!game) {
      return NextResponse.json({ error: "Unknown game" }, { status: 404 });
    }

    await dbConnect();
    const now = new Date();

    if (editionSlug) {
      // Only a real edition of this game can be added; hidden ones resolve by
      // direct reference but are not offered, so they are refused here too.
      const edition = await getEditionBySlug(game, editionSlug);
      if (!edition) {
        return NextResponse.json({ error: "Unknown edition" }, { status: 404 });
      }
      const editionPlatform = game.browserPlayable ? "web" : platformFromRequest(req);
      const row = await LibraryEntry.findOneAndUpdate(
        { userId: userId, gameSlug: slug, platform: editionPlatform },
        {
          $addToSet: { savedEditions: editionSlug },
          $set: { updatedAt: now },
          // A game with an edition in the library is in the library; a new row
          // is "saved", never claimed as installed.
          $setOnInsert: {
            userId: userId,
            gameSlug: slug,
            platform: editionPlatform,
            source,
            saved: true,
            installed: false,
            addedAt: now,
          },
        },
        { upsert: true, returnDocument: "after" }
      ).lean();
      revalidateLibraryPages(slug);
      return NextResponse.json(
        { entry: docToDto(row!), editionSlug, savedEditions: row?.savedEditions ?? [] },
        { status: 201 }
      );
    }
    const saving = intent === "save";

    /**
     * Derived from the User-Agent rather than taken from the client, so a
     * request cannot put a game in the wrong device's library. Browser games
     * are filed under "web" whatever the device, since they need no install
     * and run everywhere.
     */
    const platform = game.browserPlayable ? "web" : platformFromRequest(req);

    const existing = await LibraryEntry.findOne({
      userId: userId,
      gameSlug: slug,
      platform,
    })
      .select("installed")
      .lean();
    const alreadyInstalled = Boolean(existing?.installed);

    const entry = await LibraryEntry.findOneAndUpdate(
      { userId: userId, gameSlug: slug, platform },
      {
        $set: saving
          ? {
              saved: true,
              updatedAt: now,
            }
          : {
              installed: true,
              saved: false,
              updatedAt: now,
              installedAt: now,
            },
        $setOnInsert: {
          userId: userId,
          gameSlug: slug,
          platform,
          source,
          addedAt: now,
          ...(saving ? { installed: false } : {}),
        },
      },
      { upsert: true, returnDocument: "after" }
    ).lean();

    // First install on this platform only. Store / browser claims also emit
    // `game_installed` from MobileOutboundCta (keepalive) so analytics survive
    // Play Store navigation — skip those sources here to avoid double counts.
    if (!saving && !alreadyInstalled && source === "manual") {
      void trackServerEvent({
        event: "game_installed",
        properties: {
          gameSlug: slug,
          gameTitle: game.title,
          installMethod: "manual_claim",
          platform,
          source,
        },
        userId: userId,
        timestamp: now.toISOString(),
        userAgent: req.headers.get("user-agent"),
      }).catch(() => undefined);
    }

    return NextResponse.json({ entry: docToDto(entry!) }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Library add error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const userId = await libraryUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const url = new URL(req.url);
  const slug = url.searchParams.get("slug")?.trim();
  if (!slug) {
    return NextResponse.json({ error: "slug required" }, { status: 400 });
  }

  try {
    await dbConnect();

    // Removing one saved edition leaves the game, and every other edition, alone.
    const editionSlug = url.searchParams.get("editionSlug")?.trim();
    if (editionSlug) {
      if (!/^[a-z0-9][a-z0-9-]*$/i.test(editionSlug) || editionSlug.length > 80) {
        return NextResponse.json({ error: "Invalid edition" }, { status: 400 });
      }
      const res = await LibraryEntry.updateMany(
        { userId: userId, gameSlug: slug },
        { $pull: { savedEditions: editionSlug }, $set: { updatedAt: new Date() } }
      );
      revalidateLibraryPages(slug);
      return NextResponse.json({ success: true, updated: res.modifiedCount > 0 });
    }

    // Scoped to the device making the request: removing a game from your phone
    // must not also remove the desktop copy you still have installed.
    // `?allPlatforms=1` is the deliberate opt-out for "remove everywhere".
    const allPlatforms = libraryDeleteAllPlatforms(url.searchParams.get("allPlatforms"));
    const platform = platformFromRequest(req);
    const cleanSlug = slug.replace(/^custom-/, "");
    const slugFilter = slug.startsWith("custom-")
      ? { $in: [slug, cleanSlug] }
      : { $in: [slug, `custom-${slug}`] };

    const filter: Record<string, unknown> = { userId: userId, gameSlug: slugFilter };
    if (!allPlatforms) {
      filter.$or =
        platform === "desktop"
          ? [{ platform: "desktop" }, { platform: { $exists: false } }, { platform: null }]
          : [{ platform }, { platform: "web" }];
    }

    const res = await LibraryEntry.deleteMany(filter);
    const remaining = await LibraryEntry.countDocuments({
      userId: userId,
      gameSlug: slugFilter,
    });
    if (allPlatforms || remaining === 0 || platform === "desktop") {
      await removeLibraryModsForGame(userId, slug);
      await removeLibraryModsForGame(userId, cleanSlug);
    } else {
      revalidateLibraryPages(slug);
      revalidateLibraryPages(cleanSlug);
    }
    return NextResponse.json({ success: true, deleted: res.deletedCount > 0 });
  } catch (error) {
    console.error("Library remove error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

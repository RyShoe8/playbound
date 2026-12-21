import {membership} from "@/lib/multiPass/store";
import {exclusiveLibrary} from "@/lib/multiPass/access";
import { isBaseEditionSlug } from "@/lib/playTogether/editionMatch";
import { OwnedStoreImportButton } from "@/components/OwnedStoreLibraryPanel";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { ownedStoreActions, ownedStoreCover, ownedStoreSlug, uniqueOwnedStoreGames, type OwnedStoreGame } from "@/lib/ownedStoreGames";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getServerSession } from "next-auth/next";
import { LibraryBig, LogIn, Plus } from "lucide-react";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import LibraryEntry from "@/lib/models/LibraryEntry";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import { gamesFor, listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";
import { editionPagePath } from "@/lib/editionRedirects";
import { isLauncherInstallable } from "@/lib/launcher";
import { listMods } from "@/lib/mods";
import { LibraryGrid } from "@/components/LibraryGrid";
import { AddGameButton } from "@/components/AddGameButton";
import { EmptyHint } from "@/components/ui/bits";
import {
  isLibraryPlatform,
  LIBRARY_PLATFORM_LABELS,
  platformFromUserAgent,
  visiblePlatformsFor,
} from "@/lib/libraryPlatform";
import { buildLibraryUnionEntries } from "@/lib/libraryUnion";
import { shouldOfferLauncherFromUa } from "@/lib/mobilePlay";
import {
  detectLauncherOsFromUa,
  launcherDownloadUrlForOs,
} from "@/lib/launcherDownload";
import { canAccessTesting } from "@/lib/requestIncludesTesting";

import { installedGameOwner } from "../../../public/library-owned/gameIdentity.mjs";

export const metadata: Metadata = {
  title: "Library",
  // Personal / auth route — must never be indexed.
  robots: { index: false, follow: false },
};

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ view?: string;game?:string }> }) {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const {view,game:linkedGame}=await searchParams;
  const personal=view==="favorites"||view==="collections"?view:undefined;
  const ownedView=view==="owned";
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <LibraryBig className="size-10 text-primary" />
        <h1 className="text-2xl font-extrabold">Sign in to see your library</h1>
        <p className="text-sm text-muted-foreground">
          Install with the PlayBound app, or add a catalog game you already own — synced to your account.
        </p>
        <Link
          href="/login?callbackUrl=/library"
          className="mt-2 flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
        >
          <LogIn className="size-4" /> Sign In
        </Link>
        <Link href="/signup" className="text-sm font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </div>
    );
  }

  let entries: {
    gameSlug: string;
    installed: boolean;
    saved: boolean;
    ownedElsewhere: boolean;
  }[] = [];
  let modEntries: { modSlug: string; baseGameSlug: string }[] = [];
  /** Editions added to the library without being installed, per game. */
  const savedEditionsByGame: Record<string, string[]> = {};
  /** Launcher-synced rows prove this account runs the launcher. */
  let launcherKnown = false;
  let importedDevices: { games: {slug:string; title:string}[]; mods?: {slug:string; title:string; baseGameSlug:string}[] }[] = [];
  /** Cross-platform-ineligible titles still owned only on other devices. */
  let installCounts: { games: number; editions: number; mods: number } | null = null;
  let resolveImport = (slug: string, _title?: string) => slug;
  let hiddenElsewhereCount = 0;
  let ownedStoreGames: OwnedStoreGame[] = [];

  const userAgent = (await headers()).get("user-agent") || "";
  const viewerPlatform = platformFromUserAgent(userAgent);
  const offerLauncherDownload = shouldOfferLauncherFromUa(userAgent);
  const downloadUrl = launcherDownloadUrlForOs(detectLauncherOsFromUa(userAgent));

  try {
    await dbConnect();
    const [rows, modRows, devices, storeLibraries] = await Promise.all([
      LibraryEntry.find({
        userId: session.user.id,
        $or: [{ installed: true }, { saved: true }],
      })
        .sort({ updatedAt: -1 })
        .lean(),
      LibraryModEntry.find({
        userId: session.user.id,
        installed: true,
      })
        .sort({ updatedAt: -1 })
        .lean(),
      ImportedDeviceLibrary.find({ userId: session.user.id }).select("games mods").lean<typeof importedDevices>(),
      (ownedView||personal) ? OwnedStoreLibrary.find({ userId: session.user.id }).select("games -_id").lean<{ games: OwnedStoreGame[] }[]>() : [],
    ]);
    importedDevices = devices;
    ownedStoreGames = uniqueOwnedStoreGames(storeLibraries);
    const installedGames = new Set(devices.flatMap(device => device.games.map(game => game.slug)));
    const installedEditions = new Set<string>();
    for (const row of rows) {
      if (!row.installed) continue;
      installedGames.add(row.gameSlug);
      for (const edition of [...(row.installedEditions || []), row.editionSlug]) {
        if (edition && !isBaseEditionSlug(edition)) installedEditions.add(row.gameSlug + "/" + edition);
      }
    }
    installCounts = { games: installedGames.size, editions: installedEditions.size, mods: new Set([...modRows.map(mod => mod.modSlug), ...devices.flatMap(device => (device.mods || []).map(mod => mod.slug))]).size };

    launcherKnown = rows.some((r) => r.source === "launcher");
    for (const r of rows) {
      const saved = Array.isArray(r.savedEditions) ? r.savedEditions.map(String) : [];
      if (!saved.length) continue;
      const key = String(r.gameSlug);
      savedEditionsByGame[key] = [...new Set([...(savedEditionsByGame[key] || []), ...saved])];
    }

    const existing=new Set(rows.map(r=>String(r.gameSlug)));
    const included=(await exclusiveLibrary(session.user.id,(await membership(session.user.id)).active))
      .filter(g=>g.included&&!existing.has(g.slug)).map(g=>({gameSlug:g.slug,platform:"desktop",installed:false,saved:true,editionSlug:null,installedEditions:[] as string[]}));
    const candidateSlugs = [...existing,...included.map(g=>g.gameSlug)];
    const catalogGames = await gamesFor(candidateSlugs, { includeUnpublished: true });
    const gamesBySlug = new Map(catalogGames.map((g) => [g.slug, g]));

    const importedTitles = new Map(devices.flatMap(device => device.games.map(game => [game.slug, game.title] as const)));
    const allInstalledOwners = installedGameOwner(catalogGames.filter(game => installedGames.has(game.slug)));
    if (installCounts) installCounts.games = new Set([...installedGames].map(slug => allInstalledOwners(slug, importedTitles.get(slug)))).size;
    const visiblePlatforms = visiblePlatformsFor(viewerPlatform);
    const localCatalog = new Set(rows.filter(row => row.installed && visiblePlatforms.includes(isLibraryPlatform(row.platform) ? row.platform : "desktop")).map(row => row.gameSlug));
    const owner = installedGameOwner(catalogGames.filter(game => localCatalog.has(game.slug)));
    resolveImport = (slug, title) => owner(slug, title || importedTitles.get(slug));
    const union = buildLibraryUnionEntries(
      [...rows,...included].filter(r => resolveImport(String(r.gameSlug)) === r.gameSlug).map((r) => ({
        gameSlug: String(r.gameSlug),
        platform: r.platform as string | undefined,
        installed: Boolean(r.installed),
        saved: Boolean(r.saved),
        editionSlug: r.editionSlug ? String(r.editionSlug) : null,
        installedEditions: Array.isArray(r.installedEditions)
          ? r.installedEditions.map(String)
          : r.editionSlug
          ? [String(r.editionSlug)]
          : [],
      })),
      gamesBySlug,
      viewerPlatform
    );
    entries = union.entries;
    hiddenElsewhereCount = union.hiddenElsewhereCount;

    modEntries = modRows.map((r) => ({
      modSlug: String(r.modSlug),
      baseGameSlug: String(r.baseGameSlug),
    }));
  } catch (err) {
    console.error("Library page load failed:", err);
  }

  const games = await gamesFor(
    entries.map((e) => e.gameSlug),
    { includeUnpublished: true }
  );

  const editionsByGame: Record<string, {
    slug: string;
    name: string;
    href?: string;
    type?: string;
    isDefault?: boolean;
    features?: string[];
    tags?: string[];
    shortDescription?: string;
    description?: string;
  }[]> = {};
  const editionGroups = await listEditionsForGames(games);
  for (const game of games) {
    const all = editionGroups.get(game.slug) || [];
    const publicOnly = all.filter(edition => edition.visibility === "public");
    const editions = publicOnly.length ? publicOnly : all.slice(0, 1);
    editionsByGame[game.slug] = editions.map(e => ({
      slug: e.slug,
      name: e.name,
      // The edition's own page, or the game page for a generated edition.
      href: editionPagePath(game.slug, e),
      type: e.type,
      isDefault: Boolean(e.isDefault),
      features: e.features || [],
      tags: e.tags || [],
      shortDescription: e.shortDescription,
      description: e.description,
    }));
  }

  const knownSlugs = new Set(games.map((g) => g.slug));
  const orphanEntries = entries.filter((e) => !knownSlugs.has(e.gameSlug));

  const imported = new Map(importedDevices.flatMap(device => device.games.map(game => [game.slug, game] as const)));
  const importedOrphans = [...imported.values()].filter(game => !knownSlugs.has(game.slug) && resolveImport(game.slug, game.title) === game.slug).map(game => ({
    gameSlug: game.slug, title: game.title, installed: false, saved: true, ownedElsewhere: true, imported: true,
  }));
  const hasAny = entries.length > 0 || importedOrphans.length > 0 || ownedStoreGames.length > 0;

  const allMods = await listMods({ includeAliases: true });
  const modBySlug = new Map(allMods.map((m) => [m.slug, m]));
  const modsByBase: Record<string, { slug: string; title: string }[]> = {};
  for (const entry of modEntries) {
    const mod = modBySlug.get(entry.modSlug);
    const title = mod?.title || entry.modSlug;
    const base = resolveImport(entry.baseGameSlug);
    const list = modsByBase[base] || [];
    list.push({ slug: entry.modSlug, title });
    modsByBase[base] = list;
  }

  for (const mod of new Map(importedDevices.flatMap(device => (device.mods || []).map(mod => [mod.slug, mod] as const))).values()) {
    const mods = (modsByBase[resolveImport(mod.baseGameSlug)] ||= []);
    if (!mods.some(row => row.slug === mod.slug)) mods.push({ slug: mod.slug, title: mod.title });
  }

  const canSeeTesting = canAccessTesting(session?.user);
  const allGames = await listGames({ includeTesting: canSeeTesting });
  const catalogByTitle = new Map(allGames.map(game => [game.title.trim().toLowerCase(), game]));
  const importsWithArt = importedOrphans.map(entry => {
    const match = catalogByTitle.get(entry.title.trim().toLowerCase());
    return { ...entry, genre: match?.genres[0], coverImage: match?.coverImage ||
      (/^custom-/.test(entry.gameSlug) ? `/api/library/artwork/${encodeURIComponent(entry.gameSlug)}?title=${encodeURIComponent(entry.title)}` : undefined) };
  });
  /*
   * Store-owned games join the same grid on Owned. A title already in the
   * library (catalog game or launcher import) keeps its richer card instead.
   */
  const shownTitles = new Set([...games.map(game => game.title), ...importsWithArt.map(entry => entry.title)].map(title => title.trim().toLowerCase()));
  const storeOrphans = ownedStoreGames.filter(game => {
    const key = game.title.trim().toLowerCase();
    const slug = ownedStoreSlug(game);
    if (resolveImport(slug, game.title) !== slug || shownTitles.has(key)) return false;
    shownTitles.add(key);
    return true;
  }).map(game => ({
    gameSlug: ownedStoreSlug(game), title: game.title, installed: false, saved: true, imported: true,
    genre: catalogByTitle.get(game.title.trim().toLowerCase())?.genres[0],
    coverImage: ownedStoreCover(game), store: game.store, storeActions: ownedStoreActions(game),
  }));
  const installableGames = allGames
    .filter(isLauncherInstallable)
    .map((g) => ({ slug: g.slug, title: g.title }))
    .sort((a, b) => a.title.localeCompare(b.title));

  /*
   * Library entries arrive newest-first from Mongo; the grid must still read
   * A→Z by title. Only the Add Game picker was sorted before.
   */
  const localSlugs = new Set(entries.filter(entry => entry.installed).map(entry => entry.gameSlug));
  const libraryGames = [...games].sort((a, b) => a.title.localeCompare(b.title));
  const libraryOrphans = [...orphanEntries.filter(entry => !imported.has(entry.gameSlug)), ...importsWithArt, ...(ownedView||personal ? storeOrphans : [])].sort((a, b) =>
    String(a.gameSlug).localeCompare(String(b.gameSlug))
  );

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <link rel="stylesheet" href="/library-owned/shelf.css" />
      <div className="flex flex-wrap gap-2 items-center [&>div:first-child]:mr-auto">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Library {installCounts && (
            <span className="inline-block align-middle text-sm font-medium tracking-normal text-muted-foreground">
              {installCounts.games} {installCounts.games === 1 ? "game" : "games"} · {installCounts.editions} {installCounts.editions === 1 ? "edition" : "editions"} · {installCounts.mods} {installCounts.mods === 1 ? "mod" : "mods"} installed
            </span>
          )}</h1>
        </div>
        <details className="pb-add-menu"><summary>＋ Add games</summary><div><OwnedStoreImportButton />
        {viewerPlatform === "desktop" && <a className="inline-flex items-center rounded-full border border-border px-4 py-2 text-sm font-bold" href={launcherKnown || importedDevices.length ? "playbound://import-library" : downloadUrl}>
          {launcherKnown || importedDevices.length ? "Find installed games" : "Get launcher to import games"}
        </a>}
        {isLibraryPlatform(viewerPlatform) ? (
          <AddGameButton games={installableGames} />
        ) : (
          <Link
            href="/discover"
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
          >
            <Plus className="mr-2 size-4" />
            Add Game
          </Link>
        )}</div></details>
      </div>

      {hiddenElsewhereCount > 0 && (
        <p className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
          {hiddenElsewhereCount} more game{hiddenElsewhereCount === 1 ? "" : "s"} only on other
          devices and not available on this one — open PlayBound there to play them.
        </p>
      )}

      {!hasAny ? (
        <div className="space-y-4">
          <EmptyHint icon={LibraryBig}>
            {hiddenElsewhereCount > 0
              ? `Nothing playable on ${LIBRARY_PLATFORM_LABELS[viewerPlatform]} yet — your ${hiddenElsewhereCount} game${hiddenElsewhereCount === 1 ? "" : "s"} stay on another device.`
              : ownedView
              ? "No owned games yet. Import a store library, or open a game page and add one you already own."
              : "Your library is empty. Install with the PlayBound app, or open a game page and add one you already own."}
          </EmptyHint>
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href="/discover"
              className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
            >
              Browse Discover
            </Link>
            {offerLauncherDownload ? (
              <a
                href={downloadUrl}
                className="rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold"
              >
                Download the Launcher
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <LibraryGrid key={[session.user.id,view,linkedGame].join("/")} linkedGame={linkedGame} scope={personal} owner={session.user.id}
          games={personal?libraryGames:ownedView ? libraryGames.filter(g=>!localSlugs.has(g.slug)) : libraryGames.filter(g => localSlugs.has(g.slug))}
          entries={entries}
          orphans={personal?libraryOrphans:ownedView ? libraryOrphans.filter(e=>!e.installed&&!imported.has(e.gameSlug)) : libraryOrphans.filter(e => e.installed || imported.has(e.gameSlug))}
          modsByBase={modsByBase}
          editionsByGame={editionsByGame}
          savedEditionsByGame={savedEditionsByGame}
          launcherKnown={launcherKnown}
        />
      )}
    </div>
  );
}

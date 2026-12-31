import { isPublicPartyEdition, withPartyEligibility } from "@/lib/multiplayer/catalogParty";
import {membership} from "@/lib/multiPass/store";
import {exclusiveLibrary} from "@/lib/multiPass/access";
import { isBaseEditionSlug } from "@/lib/playTogether/editionMatch";
import { OwnedStoreImportButton } from "@/components/OwnedStoreLibraryPanel";
import { ownedSources } from "@/lib/library/ownedSources";
import { connectedStoreIndex, ownedStoreActions, ownedStoreCover, ownedStoreSlug, uniqueOwnedStoreGames, type OwnedStoreGame } from "@/lib/ownedStoreGames";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import { inPreview } from "@/lib/preview";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getServerSession } from "next-auth/next";
import { LibraryBig, LogIn, Plus } from "@/components/icons";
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
  type LibraryPlatform,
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
  const savedView = view === "saved";
  const ownedView = view === "owned";
  const accountView = ownedView || savedView || !!personal;
  const owned = new Set<string>();
  const installedAnywhere = new Set<string>();
  let loadFailed = false;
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
          href={ownedView ? "/login?callbackUrl=%2Flibrary%3Fview%3Downed" : "/login?callbackUrl=/library"}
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
  const places = new Map<string, Set<string>>();
  const onDevice = (slug: string, platform: LibraryPlatform) =>
    places.set(slug, (places.get(slug) ?? new Set()).add({ desktop: "On your computer", android: "On Android", ios: "On iPhone or iPad", web: "Plays in the browser" }[platform]));
  let storeWarning: string | undefined;

  const userAgent = (await headers()).get("user-agent") || "";
  const viewerPlatform = platformFromUserAgent(userAgent);
  // A phone shows the whole library, not only what is installed on it.
  const whole = !view && (viewerPlatform === "ios" || viewerPlatform === "android");
  /** Slugs saved for later, and where each installed game lives, for the whole-library view. */
  const later = new Set<string>();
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
      accountView ? ownedSources(String(session.user.id)) : null,
    ]);
    importedDevices = devices;
    ownedStoreGames = uniqueOwnedStoreGames(storeLibraries?.libraries ?? []);
    storeWarning = storeLibraries?.warning;
    const installedGames = new Set(devices.flatMap(device => device.games.map(game => game.slug)));
    const installedEditions = new Set<string>();
    for (const row of rows) {
      if (!row.installed || row.source === "store_redirect") continue;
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
    const localCatalog = new Set(rows.filter(row => row.installed && row.source !== "store_redirect" && visiblePlatforms.includes(isLibraryPlatform(row.platform) ? row.platform : "desktop")).map(row => row.gameSlug));
    const owner = accountView || whole ? allInstalledOwners : installedGameOwner(catalogGames.filter(game => localCatalog.has(game.slug)));
    resolveImport = (slug, title) => owner(slug, title || importedTitles.get(slug));
    for (const slug of importedTitles.keys()) installedAnywhere.add(resolveImport(slug));
    for (const row of rows) {
      if (row.installed && row.source !== "store_redirect") installedAnywhere.add(resolveImport(row.gameSlug));
    }
    // Device scans describe installations. Only connected sources identify store copies.
    const union = buildLibraryUnionEntries(
      [...rows,...included].filter(r => resolveImport(String(r.gameSlug)) === r.gameSlug).map((r) => ({
        gameSlug: String(r.gameSlug),
        platform: r.platform as string | undefined,
        installed: Boolean(r.installed) && (!("source" in r) || r.source !== "store_redirect"),
        saved: Boolean(r.saved),
        editionSlug: r.editionSlug ? String(r.editionSlug) : null,
        installedEditions: Array.isArray(r.installedEditions)
          ? r.installedEditions.map(String)
          : r.editionSlug
          ? [String(r.editionSlug)]
          : [],
      })),
      gamesBySlug,
      viewerPlatform,
      accountView || whole ? "account" : "playable"
    );
    entries = union.entries;
    hiddenElsewhereCount = union.hiddenElsewhereCount;
    for (const row of rows) if (row.saved && !row.installed) later.add(resolveImport(String(row.gameSlug)));
    for (const row of rows) if (row.installed && row.source !== "store_redirect") onDevice(resolveImport(String(row.gameSlug)), isLibraryPlatform(row.platform) ? row.platform : "desktop");
    for (const slug of importedTitles.keys()) onDevice(resolveImport(slug), "desktop");

    modEntries = modRows.map((r) => ({
      modSlug: String(r.modSlug),
      baseGameSlug: String(r.baseGameSlug),
    }));
  } catch (err) {
    loadFailed = true;
    console.error("Library page load failed:", err);
  }

  const games = await gamesFor(
    entries.map((e) => e.gameSlug),
    { includeUnpublished: true }
  );

  const editionsByGame: Record<string, {
    tile?: string;
    publicActive: boolean;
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
      tile: e.linkedArt?.tile,
      publicActive: isPublicPartyEdition(e),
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

  const allMods = await listMods({ includeAliases: true, includeEditionRecords: true });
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
  const sources = new Map<string, Set<string>>();
  const sourceNames = new Map<string, string>();
  const storeLabels = new Map(["Steam","GOG","Epic","Xbox","Flatpak"].map(label => ["custom-"+label.toLowerCase()+"-",label]));
  const importedSources = new Map<string, Set<string>>();
  const addSource = (slug: string, id: string, name?: string) => {
    const source = id.match(/^custom-([^-]+)-/)?.[0];
    if (!source) return;
    const values = sources.get(slug) ?? new Set<string>();
    values.add(source);
    sources.set(slug, values);
    if (name || !sourceNames.has(source)) sourceNames.set(source, storeLabels.get(source) || name || source.slice(7,-1));
    if (name && ownedView) {
      const titles = importedSources.get(source) ?? new Set<string>();
      titles.add(slug);
      importedSources.set(source,titles);
    }
  };
  const aliases = new Map<string, string[]>();
  for (const [id, game] of imported) {
    const slug = resolveImport(id, game.title);
    aliases.set(slug,[...(aliases.get(slug) || []),id]);
    addSource(slug,id);
  }
  const lookup = connectedStoreIndex([
    ...games.map(game => ({slug:game.slug,title:game.title,steamAppId:game.steamAppId ?? undefined,sources:aliases.get(game.slug)})),
    ...importsWithArt.map(entry => ({slug:entry.gameSlug,title:entry.title})),
    ...orphanEntries.map(entry => ({slug:entry.gameSlug})),
  ]);
  const storeRows = new Map<string, {game:OwnedStoreGame; stores:Set<string>; actions:Map<string,string>}>();
  let focusedGame=linkedGame;
  const requests = new Map<string,Set<string>>();
  const existingCards = new Set([...knownSlugs,...imported.keys(),...orphanEntries.map(entry=>entry.gameSlug)]);
  for (const game of ownedStoreGames) {
    const id = ownedStoreSlug(game);
    const slug = lookup(game);
    if(linkedGame&&(linkedGame===id||linkedGame===game.catalogSlug))focusedGame=slug;
    addSource(slug,id,game.store);
    owned.add(slug);
    const row = storeRows.get(slug) ?? {game, stores:new Set<string>(),actions:new Map<string,string>()};
    row.stores.add(game.store);
    if(ownedStoreActions({...game,playniteId:undefined}).length){
      const ids=requests.get(slug)??new Set<string>();
      ids.add(id);requests.set(slug,ids);
    }
    for (const [label,href] of ownedStoreActions(game)) row.actions.set(href,label);
    storeRows.set(slug,row);
  }
  const storeCards = [...storeRows].map(([gameSlug,{game,stores,actions}]) => ({
    gameSlug, title: game.title, installed: false, saved: false, imported: true,
    genre: catalogByTitle.get(game.title.trim().toLowerCase())?.genres[0],
    coverImage: ownedStoreCover(game), store:[...stores].join(" · "),
    storeActions: [...actions].map(([href,label]):[string,string] => [label,href]),
  }));
  const storeOrphans = storeCards.filter(e=>!existingCards.has(e.gameSlug));
  const installableGames = allGames
    .filter(isLauncherInstallable)
    .map((g) => ({ slug: g.slug, title: g.title }))
    .sort((a, b) => a.title.localeCompare(b.title));

  /*
   * Library entries arrive newest-first from Mongo; the grid must still read
   * A→Z by title. Only the Add Game picker was sorted before.
   */
  const localSlugs = new Set(entries.filter(entry => entry.installed).map(entry => entry.gameSlug));
  const libraryGames = games.map(game => withPartyEligibility(game, editionGroups.get(game.slug))).sort((a, b) => a.title.localeCompare(b.title));
  const libraryOrphans = [...orphanEntries.filter(entry => !imported.has(entry.gameSlug)), ...importsWithArt, ...storeOrphans].sort((a, b) =>
    String(a.gameSlug).localeCompare(String(b.gameSlug))
  );

  const inView = (slug:string, local:boolean) => personal || whole ? true :
    ownedView ? owned.has(slug) : savedView ? !owned.has(slug) && !installedAnywhere.has(slug) : local;
  const visibleGames = libraryGames.filter(g=>inView(g.slug,localSlugs.has(g.slug)));
  const visibleOrphans = libraryOrphans.filter(e=>inView(e.gameSlug, e.installed || imported.has(e.gameSlug)));
  const visibleKeys = new Set([...visibleGames.map(g=>g.slug),...visibleOrphans.map(e=>e.gameSlug)]);
  const confirmed = [...visibleKeys].filter(key=>installedAnywhere.has(key));
  const sourceCounts = new Map<string,number>();
  if (ownedView) for (const slug of installedAnywhere) {
    for (const key of sources.get(slug) ?? []) sourceCounts.set(key,(sourceCounts.get(key) ?? 0)+1);
  }
  const scannedStores = [...sourceNames].filter(([key])=>storeLabels.has(key) && !importedSources.has(key) && sourceCounts.has(key));
  const hasAny = visibleKeys.size > 0;
  const savedCount = ownedView ? new Set([...libraryGames.map(game=>game.slug),...libraryOrphans.map(entry=>entry.gameSlug)]
    .filter(slug=>!installedAnywhere.has(slug)&&!owned.has(slug))).size : 0;
  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <link rel="stylesheet" href="/library-owned/shelf.css" />
      <div className="flex flex-wrap gap-2 items-center [&>div:first-child]:mr-auto">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{ownedView ? "Owned" : savedView ? "Saved & included" : personal === "favorites" ? "Favorites" : "Library"} {installCounts && !personal && (
            <span className="inline-block align-middle text-sm font-medium tracking-normal text-muted-foreground" style={inPreview("library") ? {display:"block",fontFamily:"var(--font-sans,system-ui)"} : undefined}>
              {ownedView ? `${visibleKeys.size} ${visibleKeys.size===1?"game":"games"} owned · ${confirmed.length} installed across devices · ${visibleKeys.size-confirmed.length} not installed`
                : savedView ? "Saved for later or included with a subscription" : <>{installCounts.games} {installCounts.games === 1 ? "game" : "games"} · {installCounts.editions} {installCounts.editions === 1 ? "edition" : "editions"} · {installCounts.mods} {installCounts.mods === 1 ? "mod" : "mods"} installed across devices</>
              }
            </span>
          )}</h1>
        </div>
        {ownedView && <OwnedStoreImportButton />}
        <details className="pb-add-menu"><summary>＋ Add games</summary><div>{!ownedView && <OwnedStoreImportButton />}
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

      {ownedView && !loadFailed && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        {storeWarning && <p role="status" className="w-full text-amber-500">{storeWarning}</p>}
        {!ownedStoreGames.length && !storeWarning && <p>No store libraries synced yet. Import one to see games you own but haven’t installed.</p>}
        {[...importedSources].map(([key, titles]) => (
          <span key={key} className="rounded-lg border border-border bg-card px-3 py-1.5">
            <strong className="text-foreground">{sourceNames.get(key)}</strong> · {titles.size} imported
          </span>
        ))}
        {scannedStores.map(([key,name]) => (
          <span key={key} className="rounded-lg border border-border bg-card px-3 py-1.5">
            <strong className="text-foreground">{name}</strong> · {sourceCounts.get(key)} installed only
          </span>
        ))}
        {scannedStores.length>0 && ownedStoreGames.length>0 && <p className="w-full">
          Missing games? Choose <strong className="text-foreground">Store accounts</strong> to include games you haven’t installed.
        </p>}
      </div>}
      {inPreview("library") && <nav aria-label="Library views" className="grid grid-cols-3 rounded-xl border border-border bg-card p-1 lg:hidden">
        {([[whole ? "All" : "Installed",""],["Owned","owned"],["Favorites","favorites"]] as const).map(([name,tab])=>
          <Link key={tab} href={tab?"/library?view="+tab:"/library"}
            aria-current={(view||"")===tab?"page":undefined}
            className="flex min-h-11 items-center justify-center rounded-lg text-sm font-bold text-muted-foreground hover:bg-muted aria-[current=page]:bg-primary/15 aria-[current=page]:text-primary">
            {name}
          </Link>)}
      </nav>}

      {savedCount>0 && <Link className="inline-flex min-h-11 items-center text-sm font-bold text-primary" href="/library?view=saved">Saved &amp; included ({savedCount}) →</Link>}
      {savedView && <Link className="inline-flex min-h-11 items-center text-sm font-bold text-primary" href="/library?view=owned">← All owned games</Link>}
      {hiddenElsewhereCount > 0 && (
        <p className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
          {hiddenElsewhereCount} more game{hiddenElsewhereCount === 1 ? "" : "s"} only on other
          devices and not available on this one — open PlayBound there to play them.
        </p>
      )}

      {loadFailed ? <p role="alert">Your library couldn’t be loaded. <Link className="font-bold underline" href={view ? "/library?view="+encodeURIComponent(view) : "/library"}>Try again</Link></p> : !hasAny ? (
        <div className="space-y-4">
          <EmptyHint icon={LibraryBig}>
            {hiddenElsewhereCount > 0
              ? `Your ${hiddenElsewhereCount === 1 ? "game is" : hiddenElsewhereCount + " games are"} on another device.`
              : ownedView
              ? "Connect a store or import a library to see your games here. Your installed games are still in Installed."
              : whole ? "Your library is empty. Open a game and tap Save to keep it here." : "Your library is empty. Install with the PlayBound app, or open a game page and add one you already own."}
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
        <LibraryGrid key={[session.user.id,view,linkedGame].join("/")} linkedGame={focusedGame} scope={personal} owner={session.user.id}
          games={visibleGames}
          entries={entries}
          orphans={visibleOrphans}
          accountView={accountView || whole}
          first={whole ? [...later] : undefined}
          notes={whole ? Object.fromEntries([...visibleKeys].map(slug => [slug, [...(places.get(slug) ?? (later.has(slug) ? ["Saved"] : []))].join(" · ")])) : undefined}
          ownedInstalls={ownedView ? confirmed : undefined}
          storeProducts={ownedView ? Object.fromEntries([...requests].map(([slug,ids])=>[slug,[...ids]])) : undefined}
          storeCopies={ownedView ? Object.fromEntries(storeCards.filter(e=>existingCards.has(e.gameSlug)).map(e=>[e.gameSlug,e])) : undefined}
          sourceNames={[...sourceNames]}
          sourceKeys={Object.fromEntries([...sources].map(([key,values])=>[key,[...values]]))}
          modsByBase={modsByBase}
          editionsByGame={editionsByGame}
          savedEditionsByGame={savedEditionsByGame}
          launcherKnown={launcherKnown}
        />
      )}
    </div>
  );
}

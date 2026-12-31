"use client";

import { inPreview } from "@/lib/preview";
import { PartyLink, showParty } from "@/components/friends/PartyWorkspace";
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { useStoreDevices } from "./StoreDevicePicker";
import { rankGames } from "../../public/library-owned/gameSearch.mjs";
import { steamArt } from "../../public/library-owned/steamArt.mjs";
import {createShelf} from "../../public/library-owned/sync.mjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Download, ExternalLink, FolderOpen, LibraryBig, Play, Trash2, UserPlus, Users, Star } from "@/components/icons";
import { editionCountFor, preferredInstall } from "@/lib/library/installedEditions";
import { EditionTile } from "@/components/editions/EditionTile";
import type { Game } from "@/lib/data/types";
import {
  launcherInstallUrl,
  launcherOpenFolderUrl,
  launcherPlayUrl,
  launcherUninstallUrl,
} from "@/lib/launcher";
import { startPcUninstall } from "@/lib/watchLibraryGone";
import { CoverImage } from "@/components/CoverImage";
import { GameArt } from "@/components/GameArt";
import { CardCategoryTags } from "@/components/CardCategoryTags";
import { supportsController } from "@/lib/controller/support";
import { LibraryModsDisclosure, type LibraryModItem } from "@/components/LibraryModsDisclosure";
import { LibraryDeviceHint } from "@/components/LibraryDeviceHint";
import { LauncherInstallButton } from "@/components/LauncherInstallButton";
import { LauncherKnownProvider, useLauncherKnown } from "@/components/LauncherKnownContext";
import { useLauncherOs } from "@/hooks/useLauncherOs";
import { launcherDownloadUrlForOs } from "@/lib/launcherDownload";
import { openPlayboundDeepLink } from "@/lib/openPlayboundDeepLink";
import { CreatePartyPanel } from "@/components/friends/CreatePartyPanel";
import { Badge } from "@/components/ui/bits";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { shouldOfferLauncher, resolveMobileOutbound, parseMobileOs } from "@/lib/mobilePlay";
import { MobileOutboundCta } from "@/components/MobileOutboundCta";
import { hasServerBrowser } from "@/lib/servers/browserGames";
import { editionSupportsMultiplayer, gameSupportsParty } from "@/lib/multiplayer/support";
import { pulseEditionsFor, supportsPulseSelection } from "@/lib/servers/pulseCoverage";
import { usePartyStore } from "@/stores/partyStore";
import { cn } from "@/lib/utils";

/**
 * Which games have their editions open, remembered across navigations.
 *
 * The launcher keeps the same thing under the same name, for the same reason:
 * a library is a list you come back to, and re-opening the one game you were
 * looking at every time is a small tax paid constantly. Failures are ignored —
 * private windows and blocked storage both throw, and neither is a reason for
 * the page not to render.
 */
const EXPANDED_EDITIONS_KEY = "playbound_library_expanded_editions";

/*
 * Parsed once and kept, because useSyncExternalStore calls the snapshot on
 * every render and re-reading localStorage each time would be wasteful — and
 * a snapshot that allocates a fresh Set each call makes React re-render for
 * ever, since it compares by identity.
 */
let expandedCache: Set<string> | null = null;
const expandedListeners = new Set<() => void>();

function readExpandedEditions(): Set<string> {
  if (expandedCache) return expandedCache;
  try {
    const raw = window.localStorage.getItem(EXPANDED_EDITIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    expandedCache = new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    // Private windows and blocked site data both throw here. Neither is a
    // reason for the library not to render.
    expandedCache = new Set();
  }
  return expandedCache;
}

function writeExpandedEditions(next: Set<string>) {
  expandedCache = next;
  try {
    window.localStorage.setItem(EXPANDED_EDITIONS_KEY, JSON.stringify([...next]));
  } catch {
    /* storage is a convenience here, never a requirement */
  }
  for (const listener of expandedListeners) listener();
}

function subscribeExpanded(onChange: () => void) {
  expandedListeners.add(onChange);
  return () => {
    expandedListeners.delete(onChange);
  };
}

function useExpandedEditions(slug: string) {
  const open = useSyncExternalStore(
    subscribeExpanded,
    () => readExpandedEditions().has(slug),
    // Closed on the server, so the first client render agrees with it and the
    // stored value is applied on hydration.
    () => false
  );

  function toggle() {
    const next = new Set(readExpandedEditions());
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    writeExpandedEditions(next);
  }

  return [open, toggle] as const;
}

const subscribeMobileOs = () => () => {};
const mobileOsSnapshot = () => parseMobileOs(navigator.userAgent);
const serverMobileOs = () => "other" as const;

export type LibraryEditionItem = {
  tile?: string;
  publicActive?: boolean;
  slug: string;
  name: string;
  /** The edition's page. Falls back to the game page when absent. */
  href?: string;
  type?: string;
  isDefault?: boolean;
  features?: string[];
  tags?: string[];
  shortDescription?: string;
  description?: string;
};

export type LibraryEntryMeta = {
  gameSlug: string;
  installed: boolean;
  saved: boolean;
  ownedElsewhere?: boolean;
  editionSlug?: string | null;
  installedEditions?: string[];
};

export type LibraryOrphan = {
  coverImage?: string | null;
  genre?: string;
  title?: string;
  imported?: boolean;
  gameSlug: string;
  installed: boolean;
  saved: boolean;
  ownedElsewhere?: boolean;
  /** Set for a game from an imported store library (Owned page only). */
  store?: string;
  storeActions?: [string, string][];
};

/** Store name and its client links, sized like the other card buttons. */
function StoreOwnedActions({ entry, local = true }: { entry: LibraryOrphan; local?: boolean }) {
  return <>
    <span className="inline-flex min-h-8 items-center rounded-full border border-border px-3 text-xs font-bold text-muted-foreground">{entry.store}</span>
    {local && (entry.storeActions || []).map(([label, href]) => (
      <a key={href} href={href} className="inline-flex min-h-8 items-center justify-center rounded-full bg-secondary px-3 text-xs font-bold text-secondary-foreground hover:bg-secondary/70">{label}</a>
    ))}
  </>;
}

function RemoveFromLibraryButton({
  slug,
  className,
  label = "Remove",
  onRemoved,
}: {
  slug: string;
  className?: string;
  label?: string;
  onRemoved?: () => void;
}) {
  const router = useRouter();
  const [removing, setRemoving] = useState(false);

  async function handleRemove(e: React.MouseEvent) {
    e.stopPropagation();
    if (removing) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/library?slug=${encodeURIComponent(slug)}&allPlatforms=1`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setRemoving(false);
        return;
      }
      onRemoved?.();
      router.refresh();
    } catch {
      setRemoving(false);
    }
  }

  return (
    <button
      type="button"
      disabled={removing}
      onClick={handleRemove}
      className={cn(
        "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold bg-destructive/15 text-destructive hover:bg-destructive/25 disabled:opacity-50 transition-colors",
        className
      )}
      title="Remove from library"
    >
      <Trash2 className="size-3" /> {removing ? "Removing…" : label}
    </button>
  );
}

/**
 * "Join Multiplayer" — into a server that actually has a game happening.
 *
 * The server is chosen on click rather than on render. Deciding it for every
 * card up front would poll every master server in the catalog on every library
 * view, and the answer is stale within seconds regardless.
 *
 * The button hides itself once it knows this game has no command-line join, so
 * it never promises a one-click join it would have to deliver as "here is an
 * address, type it in yourself". That check comes back with the server lookup:
 * asking first would be a second round trip to hide a button nobody clicked.
 *
 * Actually joining is the launcher's job — the browser cannot start a game —
 * so this opens the same playbound://join link the launcher already handles.
 */
function JoinMultiplayerButton({
  slug,
  editionSlug,
  title,
  className,
}: {
  slug: string;
  editionSlug?: string | null;
  title: string;
  className: string;
}) {
  const [state, setState] = useState<"idle" | "finding" | "hidden">("idle");
  const [note, setNote] = useState<string | null>(null);

  if (state === "hidden") return null;

  async function join() {
    setState("finding");
    setNote(null);
    try {
      const query = new URLSearchParams({ handoff: "launcher" });
      if (editionSlug) query.set("edition", editionSlug);
      const res = await fetch(`/api/games/${encodeURIComponent(slug)}/best-server?${query}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("lookup failed");
      const data = (await res.json()) as {
        canDirectJoin?: boolean;
        server?: { name?: string; players?: number; maxPlayers?: number } | null;
        joinUrl?: string;
        reason?: string;
      };

      if (!data.canDirectJoin) {
        // Nothing to offer for this game — take the button away rather than
        // leaving one that will fail the same way on every press.
        setState("hidden");
        return;
      }
      if (!data.joinUrl) {
        setNote(
          data.reason === "no-servers"
            ? "No servers listed right now"
            : "No server with enough players nearby"
        );
        setState("idle");
        return;
      }
      window.location.href = data.joinUrl;
      setState("idle");
    } catch {
      setNote("Couldn't check servers");
      setState("idle");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={join}
        disabled={state === "finding"}
        className={cn(className, "bg-secondary text-secondary-foreground hover:bg-secondary/70")}
        title={`Find a busy ${title} server and join it`}
      >
        <Users className="size-3" /> {state === "finding" ? "Finding…" : "Play Online"}
      </button>
      {note ? <span className="text-[11px] text-muted-foreground">{note}</span> : null}
    </>
  );
}

/**
 * Start (or view) a party for a launcher-partyable library game.
 *
 * Panel sits on `basis-full` so it drops under the chip row inside flex-wrap
 * action strips. When the user already has an active party, Friends refuses a
 * second create — link them there instead.
 */
function LibraryStartPartyButton({
  slug,
  editionSlug,
  importedTitle,
  importedSlug,
  className,
}: {
  slug?: string;
  importedTitle?: string;
  importedSlug?: string;
  editionSlug?: string;
  className?: string;
}) {
  const partyRouter = useRouter();
  const activeParty = usePartyStore((s) => s.activeParty);
  const [open, setOpen] = useState(false);
  const chip =
    className ??
    "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold";

  if (activeParty) {
    return (
      <PartyLink
        href={`/friends?party=${encodeURIComponent(activeParty.id)}`}
        className={cn(chip, "bg-secondary text-secondary-foreground hover:bg-secondary/70")}
        title="You're already in a party"
      >
        <Users className="size-3" /> View Party
      </PartyLink>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          chip,
          open
            ? "bg-primary text-primary-foreground"
            : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
        )}
      >
        <UserPlus className="size-3" /> {open ? "Close" : "Start Party"}
      </button>
      {open ? (
        <div className="basis-full w-full">
          <CreatePartyPanel importedSlug={importedSlug && /^custom-(steam|epic|gog|flatpak|xbox)-/.test(importedSlug) ? importedSlug : undefined} initialName={importedTitle} gameSlug={slug} editionSlug={editionSlug} onCreated={(id) => { setOpen(false); if (inPreview("party")) showParty("/friends?party="+encodeURIComponent(id)); else partyRouter.push(`/friends?party=${encodeURIComponent(id)}`); }} />
        </div>
      ) : null}
    </>
  );
}

/**
 * Uninstall from this PC, for a whole game.
 *
 * Shared rather than inlined because a game with editions needs it too, and it
 * had simply been left out of that card: editions offered Folder, Locate and
 * Remove, so the only way to get the files off the disk was to remove the game
 * from the library entirely and then not have it listed anywhere.
 *
 * The watcher is what makes the card disappear. The launcher does the work out
 * of process, so there is nothing to await — the page polls the library until
 * the game stops coming back.
 */
function UninstallFromPcButton({
  slug,
  className,
  onGone,
}: {
  slug: string;
  className?: string;
  onGone?: () => void;
}) {
  const router = useRouter();
  const stopWatch = useRef<(() => void) | null>(null);

  useEffect(() => () => stopWatch.current?.(), []);

  function uninstallFromPc() {
    stopWatch.current?.();
    stopWatch.current = startPcUninstall({
      kind: "game",
      slug,
      deepLink: launcherUninstallUrl(slug),
      onGone: () => {
        onGone?.();
        router.refresh();
      },
    });
  }

  return (
    <button
      type="button"
      onClick={uninstallFromPc}
      className={className}
      title="Uninstall from this PC via the PlayBound app"
    >
      Uninstall from PC
    </button>
  );
}

function LibraryLauncherAction({ href, label, className }: { href: string; label: "Play" | "Install"; className: string }) {
  const os = useLauncherOs();
  const launcherKnown = useLauncherKnown();
  const [opening, setOpening] = useState(false);
  return <button type="button" className={className} disabled={opening} onClick={() => {
    setOpening(true);
    openPlayboundDeepLink(href, {
      downloadUrl: launcherDownloadUrlForOs(os),
      // A missed hand-off is not proof the launcher is absent when the account
      // already syncs from one; downloading Setup then is just noise.
      autoDownload: !launcherKnown,
      onResult: () => window.setTimeout(() => setOpening(false), 1500),
    });
  }}>
    {label === "Play" ? <Play className="size-3" /> : <Download className="size-3" />}
    {opening ? "Opening…" : label}
  </button>;
}

function DesktopInstalledActions({
  slug,
  editionSlug,
  title,
  hasServerBrowser,
  canStartParty,
}: {
  slug: string;
  editionSlug?: string | null;
  title: string;
  hasServerBrowser?: boolean;
  canStartParty?: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  const chip =
    "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold";

  if (hidden) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <LibraryLauncherAction href={launcherPlayUrl(slug, editionSlug)} label="Play" className={cn(chip, "bg-play text-play-foreground hover:brightness-110")} />
      {hasServerBrowser ? (
        <JoinMultiplayerButton slug={slug} editionSlug={editionSlug} title={title} className={chip} />
      ) : null}
      {canStartParty ? <LibraryStartPartyButton slug={slug} className={chip} /> : null}
      <details className="basis-full"><summary className="cursor-pointer py-2 text-sm font-semibold">Manage installation</summary><div className="flex flex-wrap gap-2">
      <a
        href={launcherOpenFolderUrl(slug)}
        className={cn(chip, "bg-secondary text-secondary-foreground hover:bg-secondary/70")}
        title="Open install folder"
      >
        <FolderOpen className="size-3" /> Folder
      </a>
      <RemoveFromLibraryButton slug={slug} onRemoved={() => setHidden(true)} />
      <UninstallFromPcButton
        slug={slug}
        onGone={() => setHidden(true)}
        className={cn(chip, "bg-secondary text-secondary-foreground hover:bg-secondary/70")}
      />
      </div></details>
    </div>
  );
}

function StatusBadges({
  installed,
  saved,
  ownedElsewhere,
  game,
}: {
  installed: boolean;
  saved: boolean;
  ownedElsewhere?: boolean;
  game?: Game;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {installed && (
        <Badge tone="play">
          <Download className="size-3" /> Installed
        </Badge>
      )}
      {saved && !installed && <Badge tone="brand">Play Later</Badge>}
      {ownedElsewhere && !installed && (
        <Badge tone="brand">On another device</Badge>
      )}
      {game ? <LibraryDeviceHint game={game} /> : null}
    </div>
  );
}

function MobileLibraryRow({
  game,
  meta,
  mods,
  editions = [],
}: {
  game: Game;
  meta?: LibraryEntryMeta;
  mods: LibraryModItem[];
  editions?: LibraryEditionItem[];
}) {
  const installed = Boolean(meta?.installed);
  const saved = Boolean(meta?.saved);
  const ownedElsewhere = Boolean(meta?.ownedElsewhere) && !installed;
  const canParty = gameSupportsParty(game, editions);
  const os = useSyncExternalStore(subscribeMobileOs, mobileOsSnapshot, serverMobileOs);

  const outbound = resolveMobileOutbound(game, os);

  return (
    <article className="rounded-xl border border-border bg-card p-3">
      <div className="flex gap-3">
        <Link href={`/games/${game.slug}`} className="relative size-20 shrink-0 overflow-hidden rounded-lg">
          <GameArt game={game} showTitle={false} iconSize="sm" className="size-20" />
        </Link>
        <div className="min-w-0 flex-1 space-y-1.5">
          <Link href={`/games/${game.slug}`} className="block truncate text-base font-bold hover:underline">
            {game.title}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{game.genres.join(" · ")}</p>
          <StatusBadges
            installed={installed}
            saved={saved}
            ownedElsewhere={ownedElsewhere}
            game={game}
          />
          <CardCategoryTags genres={game.genres} features={game.features} tags={game.tags} controller={supportsController(game)} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
        {installed ? (
          <MobileOutboundCta
            game={game}
            outbound={outbound}
            surface="library_mobile"
            skipLibraryClaim
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-play px-3 text-sm font-bold text-play-foreground"
          >
            <Play className="size-3.5" /> Play
          </MobileOutboundCta>
        ) : ownedElsewhere ? (
          <MobileOutboundCta
            game={game}
            outbound={outbound}
            surface="library_mobile_install"
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-sm font-bold text-primary-foreground"
          >
            <Download className="size-3.5" /> Install
          </MobileOutboundCta>
        ) : null}
        {canParty ? (
          <LibraryStartPartyButton
            slug={game.slug}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold"
          />
        ) : null}
        <Link
          href={`/games/${game.slug}`}
          className={cn(
            "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-secondary px-3 text-sm font-bold",
            installed || ownedElsewhere || canParty ? "flex-none" : "flex-1"
          )}
        >
          <ExternalLink className="size-3.5" /> Open
        </Link>
      </div>
      <div className="mt-2">
        <LibraryModsDisclosure mods={mods} />
      </div>
    </article>
  );
}

function ImportedCover({ entry, title, backdrop = false }: { entry: LibraryOrphan; title: string; backdrop?: boolean }) {
  const sources = steamArt(entry.gameSlug, entry.coverImage, "", backdrop);
  const [failure, setFailure] = useState({ first: "", index: 0 });
  const index = failure.first === sources[0] ? failure.index : 0;
  if (sources[index]) return (
    // Imported store and local fallback URLs are already sized by the provider.
    // eslint-disable-next-line @next/next/no-img-element
    <img key={sources[index]} src={sources[index]} alt={backdrop ? "" : `${title} cover art`} loading="lazy"
      className={backdrop ? "pb-backdrop" : "absolute inset-0 size-full object-cover"}
      onError={() => setFailure({ first: sources[0], index: index + 1 })} />
  );
  return backdrop ? null : <span aria-hidden="true">{title.charAt(0)}</span>;
}

function MobileOrphanRow({
  entry,
  local,
  mods,
}: {
  entry: LibraryOrphan;
  local: boolean;
  mods: LibraryModItem[];
}) {
  const title = entry.title || entry.gameSlug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return (
    <article className="rounded-xl border border-border bg-card p-3">
      <div className="flex gap-3">
        <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary text-2xl font-extrabold text-muted-foreground">
          <ImportedCover entry={entry} title={title} />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-base font-bold">{title}</p>
          <StatusBadges
            installed={entry.installed}
            saved={entry.saved}
            ownedElsewhere={entry.ownedElsewhere}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
        {entry.store ? <StoreOwnedActions entry={entry} local={local} /> : entry.imported ? <LibraryStartPartyButton importedTitle={title} importedSlug={entry.gameSlug} /> : <RemoveFromLibraryButton
          slug={entry.gameSlug}
          label="Remove from Library"
          className="min-h-9 flex-1 justify-center !text-sm"
        />}
      </div>
      {mods.length > 0 && (
        <div className="mt-2">
          <LibraryModsDisclosure mods={mods} />
        </div>
      )}
    </article>
  );
}

function MobileOwnedElsewhereInstall({ game }: { game: Game }) {
  const os = useSyncExternalStore(subscribeMobileOs, mobileOsSnapshot, serverMobileOs);
  const outbound = resolveMobileOutbound(game, os);
  return (
    <MobileOutboundCta
      game={game}
      outbound={outbound}
      surface="library_install"
      className="inline-flex min-h-8 items-center justify-center gap-1 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground"
    >
      <Download className="size-3" /> Install
    </MobileOutboundCta>
  );
}

/**
 * Add one edition to the library without installing it, or take it back out.
 *
 * Distinct from Install: this records intent ("I want this edition") and never
 * starts the launcher. The state is optimistic and rolls back if the request
 * fails, mirroring the game-level button.
 */
function AddEditionToLibraryButton({
  slug,
  editionSlug,
  editionName,
  initiallySaved,
  className,
}: {
  slug: string;
  editionSlug: string;
  editionName: string;
  initiallySaved: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initiallySaved);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    const next = !saved;
    setSaved(next);
    try {
      const res = next
        ? await fetch("/api/library", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug, editionSlug, intent: "save" }),
          })
        : await fetch(
            `/api/library?slug=${encodeURIComponent(slug)}&editionSlug=${encodeURIComponent(editionSlug)}`,
            { method: "DELETE" }
          );
      if (!res.ok) setSaved(!next);
      else router.refresh();
    } catch {
      setSaved(!next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void toggle()}
      aria-pressed={saved}
      title={saved ? `Remove ${editionName} from your library` : `Add ${editionName} to your library`}
      className={cn(className, "disabled:opacity-60")}
    >
      {saved ? <Check className="size-3" /> : <LibraryBig className="size-3" />}
      {saved ? "In Library" : "Add to Library"}
    </button>
  );
}

function DesktopLibraryRow({
  game,
  meta,
  mods,
  showLauncherActions,
  editions = [],
  savedEditions = [],
}: {
  game: Game;
  meta?: LibraryEntryMeta;
  mods: LibraryModItem[];
  showLauncherActions: boolean;
  editions?: LibraryEditionItem[];
  savedEditions?: string[];
}) {
  const savedEditionsSet = new Set(savedEditions);
  const installed = Boolean(meta?.installed);
  const saved = Boolean(meta?.saved);
  const ownedElsewhere = Boolean(meta?.ownedElsewhere) && !installed;
  const canParty = gameSupportsParty(game, editions);

  const installedEditionsList =
    Array.isArray(meta?.installedEditions) && meta.installedEditions.length > 0
      ? meta.installedEditions
      : meta?.installed
      ? [meta.editionSlug || "official"]
      : [];
  const installedEditionsSet = new Set(installedEditionsList);

  const primary = preferredInstall(meta);
  const hasEditionPanel = editions.length > 1 || editionCountFor(editions) > 0;
  const [editionsOpen, toggleEditions] = useExpandedEditions(game.slug);

  return (
    <article className="flex gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/30">
      <Link href={`/games/${game.slug}`} className="relative w-28 shrink-0 overflow-hidden rounded-lg shadow-sm transition-transform hover:scale-105">
        <GameArt game={game} shape="poster" className="aspect-[3/4]" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href={`/games/${game.slug}`} className="block truncate text-xl font-bold hover:underline">
              {game.title}
            </Link>
            <p className="truncate text-sm text-muted-foreground">{game.genres.join(" · ")}</p>
          </div>
          <CardCategoryTags genres={game.genres} features={game.features} tags={game.tags} controller={supportsController(game)} />
        </div>
        <div className="mt-2">
          <StatusBadges
            installed={installed}
            saved={saved}
            ownedElsewhere={ownedElsewhere}
            game={game}
          />
        </div>

        {hasEditionPanel && showLauncherActions ? (
          <div className="mt-3 rounded-xl border border-border/70 bg-muted/20 p-2.5">
            {/*
              * Collapsed by default, like the launcher's. A game with six
              * editions otherwise makes a card three times the height of its
              * neighbours before anyone has asked to see them.
              */}
            <button
              type="button"
              onClick={toggleEditions}
              aria-expanded={editionsOpen}
              className="flex w-full items-center justify-between gap-1 rounded-lg text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
            >
              <span>Editions ({editions.length})</span>
              <ChevronDown
                className={cn("size-3.5 shrink-0 transition-transform", editionsOpen && "rotate-180")}
              />
            </button>
            <div className={cn("mt-1.5 space-y-1.5", !editionsOpen && "hidden")}>
              {editions.map((ed) => {
                const isEdInstalled = installedEditionsSet.has(ed.slug);
                const isEdParty = canParty && ed.publicActive && editionSupportsMultiplayer(ed, game);
                return (
                  <div
                    key={ed.slug}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card/70 px-3 py-1.5 text-xs border border-border/40"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {editionsOpen && ed.tile && <EditionTile src={ed.tile} title={ed.name} compact />}
                      <Link
                        href={ed.href || `/games/${game.slug}`}
                        className="font-semibold truncate text-foreground hover:underline"
                      >
                        {ed.name}
                      </Link>
                      {ed.isDefault ? (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Default
                        </span>
                      ) : null}
                      {isEdInstalled ? (
                        <span className="rounded bg-play/15 px-1.5 py-0.5 text-[10px] font-semibold text-play">
                          Installed
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isEdInstalled ? (
                        <>
                          <LibraryLauncherAction href={launcherPlayUrl(game.slug, ed.slug)} label="Play" className="inline-flex min-h-7 items-center gap-1 rounded-full bg-play px-2.5 text-[11px] font-bold text-play-foreground hover:brightness-110" />
                          {supportsPulseSelection(game.slug, ed.slug) && (
                            <JoinMultiplayerButton slug={game.slug} editionSlug={ed.slug} title={game.title}
                              className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold hover:bg-secondary/70" />
                          )}
                          {/*
                            * Scoped to this edition. A plain link rather than
                            * the watched button below it, because the game
                            * stays in the library when one of several editions
                            * goes — there is no "gone" for the watcher to see.
                            */}
                          <a
                            href={launcherUninstallUrl(game.slug, ed.slug)}
                            className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold text-secondary-foreground hover:bg-secondary/70"
                            title={`Uninstall ${ed.name} from this PC`}
                          >
                            <Trash2 className="size-3" /> Uninstall
                          </a>
                        </>
                      ) : (
                        <>
                          <LibraryLauncherAction href={launcherInstallUrl(game.slug, ed.slug)} label="Install" className="inline-flex min-h-7 items-center gap-1 rounded-full bg-primary px-2.5 text-[11px] font-bold text-primary-foreground hover:brightness-110" />
                          <AddEditionToLibraryButton
                            slug={game.slug}
                            editionSlug={ed.slug}
                            editionName={ed.name}
                            initiallySaved={savedEditionsSet.has(ed.slug)}
                            className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold text-secondary-foreground hover:bg-secondary/70"
                          />
                        </>
                      )}
                      {isEdParty ? (
                        <LibraryStartPartyButton
                          slug={game.slug}
                          editionSlug={ed.slug}
                          className="inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold"
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {installed && !editions.some(ed => ed.slug === primary) && (
                <>
                  <LibraryLauncherAction href={launcherPlayUrl(game.slug, primary)} label="Play" className="inline-flex min-h-7 items-center gap-1 rounded-full bg-play px-2.5 text-[11px] font-bold text-play-foreground" />
                  {supportsPulseSelection(game.slug, primary) && (
                    <JoinMultiplayerButton slug={game.slug} editionSlug={primary} title={game.title}
                      className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold hover:bg-secondary/70" />
                  )}
                </>
              )}
              {canParty ? (
                <LibraryStartPartyButton
                  slug={game.slug}
                  className="inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold"
                />
              ) : null}
              {installed ? (
                <>
                  <a
                    href={launcherOpenFolderUrl(game.slug)}
                    className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold text-secondary-foreground hover:bg-secondary/70"
                    title="Open install folder"
                  >
                    <FolderOpen className="size-3" /> Folder
                  </a>
                </>
              ) : null}
              <RemoveFromLibraryButton slug={game.slug} className="!min-h-7" />
              {installed && showLauncherActions ? (
                <UninstallFromPcButton
                  slug={game.slug}
                  className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-2.5 text-[11px] font-bold text-secondary-foreground hover:bg-secondary/70"
                />
              ) : null}
            </div>
          </div>
        ) : (
          <div className="mt-auto pt-3 flex flex-wrap gap-2">
            {installed && showLauncherActions ? (
              <DesktopInstalledActions
                slug={game.slug}
                editionSlug={primary}
                title={game.title}
                hasServerBrowser={pulseEditionsFor(game.slug).length
                  ? supportsPulseSelection(game.slug, primary) : hasServerBrowser(game.slug)}
                canStartParty={canParty}
              />
            ) : ownedElsewhere && showLauncherActions ? (
              <div className="flex flex-wrap items-center gap-2">
                <LauncherInstallButton
                  slug={game.slug}
                  label="Install on this PC"
                  className="!px-4 !py-1.5 !text-xs"
                />
                {canParty ? <LibraryStartPartyButton slug={game.slug} /> : null}
                <RemoveFromLibraryButton slug={game.slug} />
              </div>
            ) : ownedElsewhere ? (
              <div className="flex flex-wrap items-center gap-2">
                <MobileOwnedElsewhereInstall game={game} />
                {canParty ? <LibraryStartPartyButton slug={game.slug} /> : null}
                <RemoveFromLibraryButton slug={game.slug} />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {canParty ? <LibraryStartPartyButton slug={game.slug} /> : null}
                <Link
                  href={`/games/${game.slug}`}
                  className="inline-flex min-h-8 items-center justify-center gap-1 rounded-full bg-secondary px-3 text-xs font-bold"
                >
                  <ExternalLink className="size-3" /> Open game
                </Link>
                <RemoveFromLibraryButton slug={game.slug} />
              </div>
            )}
          </div>
        )}

        {mods.length > 0 && (
          <div className="mt-2">
            <LibraryModsDisclosure mods={mods} />
          </div>
        )}
      </div>
    </article>
  );
}

export function LibraryGrid({
  owner,scope,linkedGame,accountView=false,first,notes,ownedInstalls,storeProducts={},storeCopies={},sourceNames=[],sourceKeys={},
  games,
  entries,
  orphans,
  modsByBase,
  editionsByGame = {},
  savedEditionsByGame = {},
  launcherKnown = false,
}: {
  linkedGame?:string;
  accountView?:boolean;
  /** Slugs that lead the default order. */
  first?:string[];
  /** A short line under a game, such as the device it is on. */
  notes?:Record<string,string>;
  ownedInstalls?:string[];
  storeProducts?:Record<string,string[]>;
  storeCopies?:Record<string,LibraryOrphan>;
  sourceNames?:[string,string][];
  sourceKeys?:Record<string,string[]>;
  scope?:"favorites"|"collections";
  owner:string;
  games: Game[];
  entries: LibraryEntryMeta[];
  orphans: LibraryOrphan[];
  modsByBase: Record<string, LibraryModItem[]>;
  editionsByGame?: Record<string, LibraryEditionItem[]>;
  savedEditionsByGame?: Record<string, string[]>;
  /** True when the account has launcher-synced library data. */
  launcherKnown?: boolean;
}) {
  const { mode, device, setMode } = useCompatibilityFilter();
  const showLauncherActions = shouldOfferLauncher(device.type);
  const bySlug = new Map(entries.map((e) => [e.gameSlug, e]));

  const [source, setSource] = useState("");
  const [genre, setGenre] = useState("");
  type Mark = {star?:boolean;folder?:string};
  const storageKey="pb-shelf-"+owner;
  const [marks,setMarks]=useState<Record<string,Mark>>({});
  const [layout,setDensity]=useState<string|null>(null);
  const [direction,setReverse]=useState<boolean|null>(null);
  const savedDensity=useSyncExternalStore(subscribeMobileOs,()=>{try{return localStorage.getItem("pb-density")||"covers";}catch{return "covers";}},()=>"covers");
  const savedReverse=useSyncExternalStore(subscribeMobileOs,()=>{try{return localStorage.getItem("pb-sort")==="reverse";}catch{return false;}},()=>false);
  const density=layout??savedDensity;
  const reverse=direction??savedReverse;
  const [group,setGroup]=useState(ownedInstalls&&!linkedGame?"uninstalled":"");
  const [playing,setPlaying]=useState(new Map<string,string>());
  const [friendHint,setFriendHint]=useState("");
  useEffect(()=>{
    if(group!=="friends")return;
    const controller=new AbortController();
    fetch("/api/friends/availability",{signal:controller.signal,cache:"no-store"}).then(async res=>{
      if(!res.ok)throw Error();
      const data=await res.json() as {friends:{username:string;online:boolean;playing?:{slug:string}}[]};
      if(!controller.signal.aborted){
        const matches=new Map<string,string>();
        for(const f of data.friends)if(f.online&&f.playing)matches.set(f.playing.slug,f.username);
        setPlaying(matches);setFriendHint("");
      }
    }).catch(()=>{if(!controller.signal.aborted)setFriendHint("Friends unavailable. Try again later.");});
    return ()=>controller.abort();
  },[group,owner]);
  const [query, setQuery] = useState("");
  const nameFilter = query.trim().toLowerCase();
  const [selected,selectGame]=useState(()=>linkedGame&&(games.some(g=>g.slug===linkedGame)||orphans.some(o=>o.gameSlug===linkedGame))?linkedGame:"");
  const [feedback,setFeedback]=useState("");
  const [quickParty,setQuickParty]=useState(false);
  const partyRouter = useRouter();
  const inParty=usePartyStore(s=>s.activeParty?.id);
  const origin=useRef<HTMLButtonElement|null>(null);
  const top=useRef<HTMLButtonElement|null>(null);
  const sync=useRef<ReturnType<typeof createShelf>|null>(null);
  useEffect(()=>{
    const shelf=createShelf({
      owner,storage:window.localStorage,legacyKey:storageKey,
      request:async (body?:unknown)=>{
        const res=await fetch("/api/library/shelf",{
          method:body?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(12000),
          headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined
        });
        if(!res.ok)throw Error("Sync unavailable");
        return res.json();
      },
      notify:(next:Record<string,Mark>,status:string)=>{setMarks(next);setFeedback(status);}
    });
    sync.current=shelf;
    shelf.loadLocal();
    const refresh=()=>{void shelf.refresh(false);};
    refresh();
    window.addEventListener("online",refresh);
    window.addEventListener("focus",refresh);
    return ()=>{shelf.stop();sync.current=null;window.removeEventListener("online",refresh);window.removeEventListener("focus",refresh);};
  },[storageKey,owner]);
  function saveMark(slug:string,patch:Mark){
    void sync.current?.edit(slug,patch);
  }
  function closeGame(){
    selectGame("");setQuickParty(false);setFeedback("");
    requestAnimationFrame(()=>{const el=origin.current?.isConnected?origin.current:document.getElementById("library-results");el?.focus({preventScroll:true});el?.scrollIntoView({block:"nearest"});});
  }
  const catalog=new Map(games.map(g=>[g.slug,g]));
  const imports=new Map(orphans.map(e=>[e.gameSlug,e]));
  function partyFor(slug:string){
    const game=catalog.get(slug);
    return game?gameSupportsParty(game,editionsByGame[slug]||[]):Boolean(imports.get(slug)?.imported&&!imports.get(slug)?.store);
  }
  function include(slug:string){
    if(selected===slug)return true;
    if(scope==="favorites"&&!marks[slug]?.star||scope==="collections"&&!marks[slug]?.folder)return false;
    const game=catalog.get(slug);
    switch(group){
      case "uninstalled":return !installed.has(slug);
      case "party":return partyFor(slug);
      case "friends":return playing.has(slug);
      case "server":return game&&hasServerBrowser(game.slug);
      case "star":return marks[slug]?.star;
      case "mods":return !!modsByBase[slug]?.length;
      case "pad":return game&&supportsController(game);
      case "editions":return editionCountFor(editionsByGame[slug] || []) > 0;
      default:return true;
    }
  }
  const genreOptions = [...new Set([
    ...games.flatMap(game => game.genres.map(value => value.trim())),
    ...orphans.map(entry => entry.genre?.trim() || ""),
  ].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const remote=useStoreDevices(!!ownedInstalls);
  const localStores=showLauncherActions && !remote.target;
  const installed = new Set(remote.target?.installed??ownedInstalls);
  if(remote.target)for(const [slug,products] of Object.entries(storeProducts)){
    if(products.some(id=>installed.has(id)))installed.add(slug);
  }
  const storeLabels = new Map(sourceNames);
  for(const store of ["Steam","GOG","Epic","Xbox","Flatpak"]) {
    const key = "custom-"+store.toLowerCase()+"-";
    if (!accountView || storeLabels.has(key)) storeLabels.set(key,store);
  }
  const matchesSource = (slug:string, imported=false) => !source ||
    (source==="catalog" ? !imported : slug.startsWith(source) ||
      (Object.hasOwn(sourceKeys,slug) && sourceKeys[slug].some(key=>key.startsWith(source))));
  const matchingGames = games.filter(game => matchesSource(game.slug) &&
    (!genre || game.genres.some(value => value.trim() === genre)) &&
    (accountView || mode !== "compatible" || isGameCompatible(game, device.type))
  );
  const matchingOrphans = orphans.filter(entry => matchesSource(entry.gameSlug,entry.imported) && (!genre || entry.genre?.trim() === genre));
  const candidates = [
    ...matchingGames.map(game => ({ slug: game.slug, title: game.title, aliases: game.aliases })),
    ...matchingOrphans.map(entry => ({ slug: entry.gameSlug, title: entry.title || entry.gameSlug.replaceAll("-", " ") })),
  ].filter(item=>include(item.slug));
  const ordered = nameFilter ? rankGames(candidates, nameFilter, { titlesOnly:true }) : candidates.sort((a,b) => a.title.localeCompare(b.title));
  if(reverse)ordered.reverse();
  if(first?.length&&!nameFilter){
    const lead=new Set(first);
    ordered.sort((a,b)=>Number(lead.has(b.slug))-Number(lead.has(a.slug)));
  }
  const selectedIndex=selected?ordered.findIndex(item=>item.slug===selected):-1;
  const rank = new Map(ordered.map((entry, index) => [entry.slug, index]));
  const visibleGames = matchingGames.filter(game => rank.has(game.slug)).sort((a,b) => rank.get(a.slug)! - rank.get(b.slug)!);
  const visibleOrphans = matchingOrphans.filter(entry => rank.has(entry.gameSlug)).sort((a,b) => rank.get(a.gameSlug)! - rank.get(b.gameSlug)!);
  const emptyFiltered = !accountView && mode === "compatible" && !source && !genre && !group && !nameFilter && ordered.length === 0;

  const desktopCards: { key: string; node: React.ReactNode }[] = [
    ...visibleGames.map((game) => ({
      key: game.slug,
      node: (
        <DesktopLibraryRow
          key={game.slug}
          game={game}
          meta={bySlug.get(game.slug)}
          mods={modsByBase[game.slug] || []}
          showLauncherActions={localStores}
          editions={editionsByGame[game.slug] || []}
          savedEditions={savedEditionsByGame[game.slug] || []}
        />
      ),
    })),
    ...visibleOrphans.map((entry) => {
      const title = entry.title || entry.gameSlug
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      return {
        key: entry.gameSlug,
        node: (
          <article
            key={entry.gameSlug}
            className="flex gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/30"
          >
            <div className="relative flex w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary text-4xl font-extrabold text-muted-foreground shadow-sm">
              <ImportedCover entry={entry} title={title} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="truncate text-xl font-bold">{title}</p>
              <div className="mt-2">
                <StatusBadges
                  installed={entry.installed}
                  saved={entry.saved}
                  ownedElsewhere={entry.ownedElsewhere}
                />
              </div>
              <div className="mt-auto pt-3 flex flex-wrap gap-2">
                {entry.store ? <StoreOwnedActions entry={entry} local={localStores && !installed.has(entry.gameSlug)} /> : entry.imported ? <>
                  {showLauncherActions && <a className="inline-flex min-h-8 items-center justify-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground" href={`playbound://play/${encodeURIComponent(entry.gameSlug)}`}>Open in launcher</a>}
                  <LibraryStartPartyButton importedTitle={title} importedSlug={entry.gameSlug} />
                </> : entry.installed && showLauncherActions ? (
                  <DesktopInstalledActions slug={entry.gameSlug} title={entry.gameSlug} />
                ) : (
                  <RemoveFromLibraryButton slug={entry.gameSlug} />
                )}
              </div>
              {modsByBase[entry.gameSlug] && modsByBase[entry.gameSlug].length > 0 && (
                <div className="mt-2">
                  <LibraryModsDisclosure mods={modsByBase[entry.gameSlug]} />
                </div>
              )}
            </div>
          </article>
        ),
      };
    }),
  ].sort((a,b) => rank.get(a.key)! - rank.get(b.key)!);


  return (
    <LauncherKnownProvider value={launcherKnown}>
    <div className="space-y-4 pb-shelf">
      <div id="library-results" hidden={selectedIndex>=0} tabIndex={-1} aria-label="Library results" className="pb-tools" style={selectedIndex>=0?{display:"none"}:undefined}>
        {remote.picker}
        <select aria-label="Show games" value={group} onChange={e=>{setGroup(e.target.value);setFriendHint(e.target.value==="friends"?"Checking friends…":"");setPlaying(new Map());}}>
          <option value="">{ownedInstalls?"All owned":"All games"}</option>{ownedInstalls && <option value="uninstalled">{remote.target?"Not installed on "+remote.target.name:"Not installed"}</option>}<option value="party">Play together</option><option value="star">Favorites</option><option value="friends">Friends playing</option><option value="server">Server browser</option><option value="mods">With mods</option><option value="pad">Controller</option><option value="editions">With editions</option>
        </select>
        <input className="pb-name" type="search" placeholder="Filter by game name" aria-label="Filter by game name" value={query} onChange={e=>setQuery(e.target.value)} />
        <select aria-label="Library layout" value={density} onChange={e=>{setDensity(e.target.value);try{localStorage.setItem("pb-density",e.target.value);}catch{ /* Session only */ }}}>
          <option value="covers">Covers</option><option value="compact">Compact</option><option value="list">List</option>
        </select>
        <select aria-label="Library source" className="rounded-lg border border-border bg-card p-2" value={source} onChange={event => { setSource(event.target.value);  }}>
          <option value="">All sources</option><option value="catalog">PlayBound catalog</option><option value="custom-">All imports</option>
          {[...storeLabels].map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <select aria-label="Filter by genre" className="rounded-lg border border-border bg-card p-2" value={genre} onChange={event => { setGenre(event.target.value);  }}>
          <option value="">All genres ({games.length+orphans.length})</option>
          {genreOptions.map(name => <option key={name} value={name}>{name} ({games.filter(g=>g.genres.some(x=>x.trim()===name)).length+orphans.filter(o=>o.genre?.trim()===name).length})</option>)}
        </select>
        <button aria-label="Reverse alphabetical order" aria-pressed={reverse} onClick={()=>{setReverse(!reverse);try{localStorage.setItem("pb-sort",reverse?"forward":"reverse");}catch{/* Session only */}}}>{reverse?"Z–A":"A–Z"}</button>
      </div>

      {accountView && selectedIndex<0 && <p aria-live="polite" className="text-sm text-muted-foreground">{ordered.length} {ordered.length===1?"result":"results"}{scope?null:" across all devices"}</p>}
      {!ordered.length&&!source&&!genre&&!nameFilter&&!group&&<p>{scope==="favorites"?"Open a game and choose Favorite to pin it here.":scope==="collections"?"No games in your saved collections.":"No games in this view."}</p>}
      {group==="friends"&&friendHint&&<p role="status">{friendHint}</p>}
      {!(group==="friends"&&friendHint)&&!ordered.length && (source || genre || group || nameFilter) && <p>No games match these filters. <button onClick={()=>{setSource("");setGenre("");setGroup("");setQuery("");}}>Clear filters</button></p>}
      {emptyFiltered ? (
        <div className="rounded-xl border border-border bg-card px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            None of your library games are marked compatible with this device.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setMode("all")}
              className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
            >
              Show all games
            </button>
            <Link
              href="/discover"
              className="rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold"
            >
              Browse Discover
            </Link>
          </div>
        </div>
      ) : (
        <div className="pb-covers" data-density={density}>
          {desktopCards.map(({key:slug,node})=>{
            const game=catalog.get(slug),entry=imports.get(slug);
            const meta=bySlug.get(slug)||entry;
            const title=game?.title||entry?.title||slug.replaceAll("-"," ");
            const party=partyFor(slug);
            const mark=marks[slug];
            const editions=editionsByGame[slug]||[];
            const current=selected===slug;
            const count=editionCountFor(editions);
            const play=meta?.installed&&localStores&&(!entry||entry.imported);
            return <div key={slug} className={"pb-cell"+(current?" pb-current":"")} onKeyDown={e=>{
              if(current&&e.key==="Escape"&&!e.defaultPrevented&&!document.querySelector("dialog[open],[role=dialog]"))closeGame();
            }}>
              <button type="button" className="pb-face" title={title} onClick={e=>{
                origin.current=e.currentTarget;selectGame(slug);
                requestAnimationFrame(()=>{top.current?.focus({preventScroll:true});top.current?.scrollIntoView({block:"center"});});
              }}>
                <span className="pb-art">{game?<GameArt game={game} shape="poster" showTitle={false} className="size-full"/>:entry?<ImportedCover entry={entry} title={title}/>:title[0]}</span>
                <strong>{mark?.star&&<Star aria-label="Favorite" className="mr-1 inline-block size-4 align-[-0.15em]" />}{title}</strong>
                <small>{[count ? count + (count === 1 ? " edition" : " editions") : "", ownedInstalls ? installed.has(slug) ? "Installed" : "Not installed" : "", notes?.[slug]].filter(Boolean).join(" · ")}</small>
              </button>
              {!current&&<div className="pb-fast">
                {play&&<LibraryLauncherAction href={launcherPlayUrl(slug,preferredInstall(bySlug.get(slug)))} label="Play" className=""/>}
                {party&&inParty&&<PartyLink href={`/friends?party=${encodeURIComponent(inParty)}`}>View party</PartyLink>}
                {party&&!inParty&&<button onClick={e=>{origin.current=e.currentTarget.closest(".pb-cell")!.querySelector("button");setQuickParty(true);selectGame(slug);requestAnimationFrame(()=>top.current?.focus());}}>Party</button>}
              </div>}
              {current&&<>
                {entry ? <ImportedCover entry={entry} title={title} backdrop /> : game && (
                  <CoverImage key={game.slug} className="pb-backdrop" sizes="(max-width: 800px) 100vw, 66vw"
                    src={game.linkedArt?.wide || game.screenshots?.[0] || game.coverImage || ""}
                    fallback={game.screenshots?.[0] || game.coverImage} alt={title + " artwork"} />
                )}
                <div className="pb-hubbar">
                  <button ref={top} onClick={closeGame}>← Library</button>
                  <button aria-pressed={!!mark?.star} onClick={()=>saveMark(slug,{star:!mark?.star})}><Star className={cn("mr-1 inline-block size-4 align-[-0.15em]",!mark?.star&&"opacity-45 grayscale")} />Favorite</button>
                  <span role="status">{feedback}</span>
                </div>
                {remote.controls(storeProducts[slug]||[], title, !showLauncherActions)}
                {localStores&&storeCopies[slug]&&!installed.has(slug)&&<div className="flex flex-wrap items-center gap-2"><StoreOwnedActions entry={storeCopies[slug]}/></div>}
                {quickParty&&!inParty&&<CreatePartyPanel importedSlug={entry?.gameSlug&&/^custom-(steam|epic|gog|flatpak|xbox)-/.test(entry.gameSlug)?entry.gameSlug:undefined} initialName={entry?.title} gameSlug={game?.slug} editionSlug={bySlug.get(slug)?.editionSlug||undefined} onCreated={(id) => { setQuickParty(false); if (inPreview("party")) showParty("/friends?party="+encodeURIComponent(id)); else partyRouter.push(`/friends?party=${encodeURIComponent(id)}`); }}/>}
                <div className="sm:hidden">{game?<MobileLibraryRow game={game} meta={bySlug.get(slug)} mods={modsByBase[slug]||[]} editions={editions}/>:entry?<MobileOrphanRow entry={entry} local={localStores && !installed.has(slug)} mods={modsByBase[slug]||[]}/>:null}</div>
                <div className="hidden sm:block">{node}</div>
                {game?.description && <p className="my-3 text-sm text-muted-foreground">{game.description}</p>}
                {game&&<nav aria-label="Game hub" className="pb-hub-links">
                  {bySlug.get(slug)?.installed && <Link href={"/games/"+slug+"/manage"}>Manage game</Link>}
                  <Link href={"/games/"+slug}>Game overview →</Link>
                  {game.controls?.schemes?.length?<Link href={"/games/"+slug+"?tab=controls"}>Controls</Link>:null}
                  {!!modsByBase[slug]?.length&&<Link href={"/games/"+slug+"?tab=mods"}>Mods</Link>}
                  {editions.filter(ed=>ed.href).map(ed=>(
                    <Link key={ed.slug} href={ed.href!} className={ed.tile ? "inline-flex items-center gap-2" : undefined}>
                      {ed.tile && <EditionTile src={ed.tile} title={ed.name} compact />}
                      {ed.name} →
                    </Link>
                  ))}</nav>}
              </>}
            </div>;
          })}
        </div>
      )}
    </div>
    </LauncherKnownProvider>
  );
}

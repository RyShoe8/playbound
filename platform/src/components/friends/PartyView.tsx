"use client";

import {openPartyVoice} from "./PartyVoiceDock";
import Image from "next/image";
import { CampaignRoom } from "@/components/events/NextMission";
import { partyBlocker } from "../../../public/library-owned/partyChoice.mjs";
import { partyTrial } from "../../../public/library-owned/campaignSamples.mjs";
import { PlayerPicture } from "@/components/ui/PlayerPicture";
import { inPreview } from "@/lib/preview";
import { useDevice } from "@/hooks/useDevice";
import { SendToPC } from "@/components/launch/SendToPC";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import {MultiPassBadge} from "@/components/MultiPassBadge";
import { InstallProgressBar } from "@/components/hosting/InstallProgressBar";
import { PartyGamePicker } from "@/components/friends/PartyGamePicker";
import { ArmaPartyContent } from "@/components/friends/ArmaPartyContent";
import { armaCwrJoinContent } from "@/lib/multiplayer/armaCwrSelection";
import { SavedWorldPicker } from "@/components/friends/SavedWorldPicker";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Users, Crown, LogOut, X, Phone, HardDriveDownload } from "@/components/icons";
import { CrewMark } from "@/components/hosting/CrewMark";
import { usePartyStore } from "@/stores/partyStore";
import { computePartyActions } from "@/lib/playTogether/partyActions";
import { PartyActionIconView, partyButtonClass, partyNoteClass } from "./partyActionStyle";
import type { PartyPayload } from "@/lib/playTogether/types";
import { filterGamesForParty, fitsPartySize } from "@/lib/playTogether/partyPlatforms";
import {
  PARTY_NAME_MAX,
  PARTY_VISIBILITIES,
  PARTY_VISIBILITY_LABELS,
  partyDisplayName,
} from "@/lib/playTogether/types";
import type { LaunchMethod } from "@/lib/data/types";
import { launcherJoinUrl, launcherPlayUrl } from "@/lib/launcher";
import { isBrowserGame } from "@/lib/gameLaunch";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { launcherDownloadUrlForOs } from "@/lib/launcherDownload";
import {
  detectLauncherOs,
  openDiscordInvite,
  openPlayboundDeepLink,
} from "@/lib/openPlayboundDeepLink";
import { withOutboundUtm } from "@/lib/utm";

import { DiscordLinkPrompt } from "@/components/friends/DiscordLinkPrompt";
import { PartyHostInstallPicker } from "@/components/friends/PartyHostInstallPicker";
import { PartyChat } from "@/components/friends/PartyChat";
import { PartyConfigSync } from "@/components/friends/PartyConfigSync";
import {
  PartyGameOnlineCount,
  PartyPublicServerPicker,
  type PartyPublicServerGate,
} from "@/components/friends/PartyPublicServerPicker";
import { PartyServerSettings } from "@/components/friends/PartyServerSettings";
import { PremiumSelect } from "@/components/ui/PremiumSelect";

export type PartyGameOption = {
  coverImage?:string;
  editions?: import("@/lib/multiplayer/support").EditionMultiplayerInput[];
  slug: string;
  title: string;
  website?: string;
  launchMethods?: LaunchMethod[];
  browserPlayable?: boolean;
  platforms?: string[];
  steamDeck?: boolean;
  launcherInstall?: { enabled?: boolean; kind?: string } | null;
  partyLaunchable?: boolean;
  status?: string;
  maxPlayers?: number | null;
  /**
   * Only used to decide whether the game belongs in a party at all.
   *
   * Both read by supportsMultiplayer — hotseat, LAN and split-screen games
   * only say so in tags, never features. Dropping either one here silently
   * shrinks this picker below what the launcher's party screen offers, since
   * the launcher's catalog carries both.
   */
  features?: string[];
  tags?: string[];
  genres?: string[];
};

function OrbitGuestAccess({party,accessId}:{party:string,accessId:string}){
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function request(share:boolean){
    setBusy(true);
    try {
      const response=await fetch("/api/hosting/self-hosted",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"guestRequest",party,accessId,share})});
      const data=await response.json();
      setMessage(data.ok?(share?"Request sent for review.":"Request withdrawn. Only the owner can revoke existing access."):data.error || "Couldn’t send the request.");
    } catch { setMessage("Couldn’t send the request. Try again."); }
    finally {setBusy(false);}
  }
  return <details className="my-3 rounded-lg border border-border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">Request server access</summary>
    <p className="my-2">Share your public IPv4 address with the server owner for 10 minutes. If approved, anyone using that address can reach this game port until the owner removes access.</p>
    <button type="button" disabled={busy} className="rounded-md bg-primary px-3 py-2 text-primary-foreground" onClick={()=>void request(true)}>Share and request access</button>
    <button type="button" disabled={busy} className="px-3 py-2 underline" onClick={()=>void request(false)}>Withdraw request</button>
    <p role="status">{message}</p>
  </details>;
}

export function PartyView({
  party,
  games = [],
}: {
  party: PartyPayload;
  games?: PartyGameOption[];
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const {
    leaveParty,
    removeMember,
    transferLeadership,
    setVisibility,
    setReady,
    joinGame,
    endParty,
    provisionDiscord,
    setGame,
    setHostMode,
    setSavedWorld,
    setKeepWorld,
    setName,
    setEdition,
  } = usePartyStore();
  const desktop = useDevice().isDesktop;
  const [joining,setJoining] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [worldBusy, setWorldBusy] = useState(false);
  const [worldError, setWorldError] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [discordPrompt, setDiscordPrompt] = useState<{ open: boolean; inviteUrl: string | null }>({
    open: false,
    inviteUrl: null,
  });
  const [openRaEditions, setOpenRaEditions] = useState<
    { slug: string; name: string }[] | null
  >(null);
  /** Filters the game picker; the selected party host mode controls the session. */
  const [couchCoopFilter, setCouchCoopFilter] = useState(false);
  const { mode, device } = useCompatibilityFilter();

  const isLeader = party.leaderId === userId;
  const me = party.members.find((m) => m.userId === userId);
  const isReady = me?.ready ?? false;
  const readyCount = party.members.filter(member => member.ready).length;
  const hasGame = Boolean(party.gameSlug);
  const playtest = session?.user?.tester || session?.user?.role === "admin" ? partyTrial(party) : null;
  /*
   * Online multiplayer for local-co-op: the game runs on the leader's PC and
   * everyone else joins by opening the controller link (pads ± game view).
   * Only the leader gets Start/Join Game — a member launching their own copy
   * would start a separate single-player session.
   */
  const couchMode = Boolean(party.couch?.enabled);
  /*
   * The action bar, resolved server-side so this panel and the launcher's
   * cannot disagree about labels, gating or which button is primary. The
   * fallback covers a payload built without a viewer (a public listing), where
   * there is no "you" to gate on and the bar is not shown anyway.
   */
  const actions =
    party.actions ??
    computePartyActions({
      viewerId: userId ?? "",
      leaderId: party.leaderId,
      leaderUsername: party.leaderUsername,
      status: party.status,
      gameSlug: party.gameSlug,
      hostMode: party.hostMode,
      selfHostReady: party.selfHostReady,
      members: party.members.map((m) => ({ userId: m.userId, ready: m.ready })),
      hosted: party.hosted,
      lan: party.lan,
      couch: party.couch,
    });
  // Resolved server-side; the registry that knows which games these are is not
  // something a client component should pull into its bundle.
  const couchOnly = new Set(party.couchOnlyGames || []);
  const canJoinGame =
    hasGame &&
    party.status !== "ended" &&
    (isReady || party.status === "playing" || party.status === "launching") &&
    (!couchMode || isLeader);
  const fileStatus = new Map((party.configSync?.members||[]).map(member=>{
    const label = partyBlocker(member, party.configSync?.editionSlug ?? party.editionSlug);
    return [member.userId,label];
  }));
  const catalogGame = games.find((g) => g.slug === party.gameSlug);
  /*
   * Only games a party could actually play together.
   *
   * The picker listed the whole catalog, so choosing a singleplayer game was
   * possible and produced a party that could never launch as one.
   *
   * Uses launcherInstall's predicate — the one the catalog's own isMultiplayer
   * flag is built from, and what the launcher filters on — so both pickers show
   * the same games. playTogether/multiplayer.ts has a second, text-only rule
   * that returns 16 of 61 where this returns 49: it misses OpenRA, Xonotic and
   * OpenArena, whose tags never say "multiplayer" but which have server
   * browsers.
   */
  /*
   * requiredPlatforms is resolved server-side from every member's presence, so
   * a mixed party — someone on Windows, someone on Linux — is only offered
   * games all of them can actually run. Picking a Windows-only game for a
   * party with a Linux member strands them after the group has committed to
   * it.
   */
  const partyGames = useMemo(() => {
    const couchSlugs = new Set(party.couchCapableGames || party.couchOnlyGames || []);
    return filterGamesForParty(
      games
        .filter((g) => supportsLauncherParty(g))
        .filter((g) => mode === "all" || isGameCompatible(g, device.type))
        .filter((g) => fitsPartySize(g.maxPlayers, party.members?.length || 1))
        .filter((g) =>
          couchCoopFilter ? couchSlugs.has(g.slug) : true
        ),
      party.requiredPlatforms || []
    );
  }, [
    games,
    mode,
    device.type,
    party.requiredPlatforms,
    party.members.length,
    party.couchOnlyGames,
    party.couchCapableGames,
    couchCoopFilter,
  ]);

  useEffect(() => {
    if (party.gameSlug !== "openra") {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/games/${encodeURIComponent("openra")}/editions`);
        if (!res.ok) throw new Error("editions");
        const data = (await res.json()) as {
          editions?: { slug?: string; name?: string }[];
        };
        const list = (data.editions || [])
          .map((ed) => ({
            slug: String(ed.slug || ""),
            name: String(ed.name || ed.slug || ""),
          }))
          .filter(
            (ed) =>
              ed.slug &&
              ed.slug !== "opene2140" &&
              !/e2140|earth.?2140/i.test(ed.slug)
          );
        if (!cancelled) setOpenRaEditions(list);
      } catch {
        if (!cancelled) {
          setOpenRaEditions([
            { slug: "official", name: "OpenRA (Official)" },
            { slug: "combined-arms", name: "Combined Arms" },
            { slug: "tiberian-dawn-hd", name: "Tiberian Dawn HD" },
            { slug: "ra2", name: "Romanov's Vengeance (Red Alert 2)" },
          ]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [party.gameSlug]);

  const openRaEditionName =
    openRaEditions?.find((e) => e.slug === (party.editionSlug || "official"))?.name ||
    (party.editionSlug && party.editionSlug !== "official"
      ? party.editionSlug
      : "OpenRA (Official)");

  /*
   * After the hooks, not before them. The session arrives a render late, so
   * bailing out above useMemo changed the hook count between the first and
   * second render of the same panel.
   */
  if (!userId) return null;

  const requiredPlatformLabels = (party.requiredPlatforms || []).map(
    (p) => ({ windows: "Windows", macos: "macOS", linux: "Linux" })[p] || p
  );
  const hostedReady =
    party.hosted?.status === "ready" && party.hosted.host && party.hosted.port;
  const serverAddress = hostedReady && party.hosted.enabled
    ? `${party.gameSlug === "hurry-curry" ? "ws://" : ""}${party.hosted.host}:${party.hosted.port}`
    : null;
  const joinUrl = hostedReady
    ? launcherJoinUrl(
        party.gameSlug,
        party.hosted.host!,
        party.hosted.port!,
        party.hosted.name || party.gameTitle || undefined,
        party.gameSlug === "arma-cold-war-assault-remastered" ? armaCwrJoinContent(party.editionSlug, party.modSlugs) : party.publicServer?.mod,
        party.editionSlug, party.id
      )
    : null;
  const editionHref = party.configSync?.gameSlug === party.gameSlug &&
    party.configSync.editionSlug === party.editionSlug ? party.configSync.browserEditionUrl : null;
  const browserHref = editionHref || (
    catalogGame &&
    isBrowserGame({
      browserPlayable: Boolean(catalogGame.browserPlayable),
      launchMethods: catalogGame.launchMethods ?? [],
    }) &&
    catalogGame.website
      ? withOutboundUtm(catalogGame.website, {
          campaign: "party_join_game",
          content: party.gameSlug,
        })
      : null);
  const joinHref =
    joinUrl ||
    browserHref ||
    // Hosted titles must not fall back to playbound://play — that launches a
    // local client with no server, so both players sit in single-player.
    (party.hosted?.enabled ? undefined : launcherPlayUrl(party.gameSlug,party.editionSlug,party.id));
  const joinOpensBrowser = Boolean(browserHref && !joinUrl);
  /*
   * When Connect will provision a room, do not navigate via href until we have
   * host:port. A premature playbound://play or "#" races provision and lands
   * players in single-player / an empty deep-link panel.
   */
  const waitForHostedRoom = Boolean(party.hosted?.enabled && !joinUrl && !browserHref);
  const inFlight = party.status === "playing" || party.status === "launching";
  /*
   * A virtual-LAN party has no listen server to probe, so selfHostReady never
   * arrives and waiting on it never ends. Those members are gated on the party
   * being in flight instead — see joinPartyGame.
   */
  const memberWaitingForHost =
    !isLeader &&
    !couchMode &&
    party.hostMode === "self" &&
    (party.lan?.enabled ? !inFlight : !party.selfHostReady);
  const lanReady = Boolean(
    party.lan?.enabled &&
      (party.lan.configured === false || party.lan?.status === "ready")
  );
  const joinConnectBlocked =
    memberWaitingForHost ||
    (Boolean(party.hosted?.enabled) && party.hosted?.status !== "ready") ||
    (Boolean(party.lan?.enabled) && !lanReady);
  const publicMode = hasGame && party.hostMode === "public";
  /*
   * Ready-up comes first. The server a party lands on is the last thing decided
   * before Join Game, and picking one while half the party is still installing
   * left the panel showing a chosen server nobody could reach — so the list is
   * inert until the leader is ready, and says which step it is waiting on.
   */
  const publicServerGate: PartyPublicServerGate | null = !isLeader
    ? "leader"
    : party.status === "ended" || inFlight
      ? "locked"
      : !isReady
        ? "ready"
        : null;

  function handleJoinGame(e?: React.MouseEvent) {
    if (joinConnectBlocked) {
      e?.preventDefault();
      return;
    }
    /*
     * Online local-co-op: members open the controller join URL instead of
     * launching their own game copy.
     */
    const hasCouchStream = Boolean(
      party.couch?.enabled ||
      party.hostMode === "couch" ||
      (party.gameSlug && couchOnly.has(party.gameSlug))
    );
    if (hasCouchStream && !isLeader) {
      e?.preventDefault();
      let base =
        actions.couch?.joinUrl ||
        party.couch.joinUrl ||
        (party.couch.joinCode ? `https://playbound.club/c/${party.couch.joinCode}` : "");
      if (!base) return;
      try {
        const u = new URL(base);
        if (u.protocol === "http:") {
          u.protocol = "https:";
          base = u.toString();
        }
      } catch {
        if (base.startsWith("http://")) base = `https://${base.slice(7)}`;
      }
      const sep = base.includes("?") ? "&" : "?";
      const url = `${base}${sep}view=game`;
      window.open(url, "playbound-game-view", "noopener,noreferrer");
      return;
    }
    // The original link could start a local game before a rejected join
    // returned. Only dispatch a native link for the current, accepted room.
    if (!joinOpensBrowser) e?.preventDefault();
    if (joining) { e?.preventDefault(); return; }
    setJoining(true);
    void (async () => {
      try {
        const next = await joinGame(party.id);
        const current = usePartyStore.getState().activeParty;
        if (!next || joinOpensBrowser || current?.id !== next.id ||
            current.selection !== next.selection || next.status === "ended" ||
            (next.hosted?.enabled && next.hosted.status !== "ready") ||
            (next.lan?.enabled && next.lan.configured !== false && next.lan.status !== "ready")) return;
        const ready = next.hosted?.status === "ready" && next.hosted.host && next.hosted.port;
        const url = ready ? launcherJoinUrl(next.gameSlug,next.hosted.host!,next.hosted.port!,
          next.hosted.name || next.gameTitle || undefined,
          next.gameSlug === "arma-cold-war-assault-remastered"
            ? armaCwrJoinContent(next.editionSlug, next.modSlugs) : next.publicServer?.mod,
          next.editionSlug,next.id) : !next.hosted?.enabled && !next.lan?.enabled ?
            launcherPlayUrl(next.gameSlug,next.editionSlug,next.id) : null;
        if (url) openPlayboundDeepLink(url, {
          autoDownload:false, downloadUrl:launcherDownloadUrlForOs(detectLauncherOs()),
        });
      } finally { setJoining(false); }
    })();
  }

  async function enableVoice() {
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      const response = await fetch(`/api/parties/${party.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ voiceEnabled: true }),
      });
      if (!response.ok) throw Error();
      await usePartyStore.getState().fetchParties();
    } catch {
      setVoiceError("Couldn’t enable voice. Check the party and try again.");
    } finally {
      setVoiceBusy(false);
    }
  }

  const handleLaunchVoice = async () => {
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      let inviteUrl = party.discord?.inviteUrl;
      if (!inviteUrl) {
        const result = await provisionDiscord(party.id);
        if (result.inPartyVoice) return;
        if (result.voiceUnavailable) {
          setVoiceError(result.error || "Party voice is temporarily unavailable.");
          if (result.fallbackUrl) openDiscordInvite(result.fallbackUrl);
          return;
        }
        if (!result.inviteUrl) {
          setVoiceError(result.error || "Could not launch Discord voice.");
          if (result.needsDiscordLink) {
            setDiscordPrompt({ open: true, inviteUrl: null });
          }
          return;
        }
        inviteUrl = result.inviteUrl;
      } else {
        void provisionDiscord(party.id);
      }

      openDiscordInvite(inviteUrl);
    } catch {
      setVoiceError("Could not launch Discord voice.");
    } finally {
      setVoiceBusy(false);
    }
  };

  return (
    <div data-campaign={party.campaign ? "" : undefined} className="party-lobby rounded-xl border border-border bg-card overflow-hidden">
      {party.importedSlug && party.status !== "ended" && <a className="inline-flex rounded-lg bg-primary px-3 py-2 font-bold text-primary-foreground" href={`playbound://play/${encodeURIComponent(party.importedSlug)}`}>Launch my installed copy</a>}
      {party.campaign && party.status !== "ended" && <CampaignRoom party={party} userId={userId} isLeader={isLeader} />}
      {playtest && <Link className="inline-flex m-3 rounded-lg bg-primary px-3 py-2 font-bold text-primary-foreground" href={`/events/campaigns/${playtest.key}`}>Open playtest scorecard</Link>}
      <div className="pb-ready">
        {catalogGame?.coverImage&&<Image width={44} height={62} unoptimized alt={(party.gameTitle || "Party game") + " cover art"} src={catalogGame.coverImage}/>}
        <div><small>Party lobby</small><strong>{party.gameTitle||"Choose a game"}</strong></div>
        <div className="ml-auto"><strong>{readyCount} of {party.members.length} ready</strong>
        <progress aria-label="Players ready" value={readyCount} max={party.members.length||1}/></div>
      </div>
      <div className="party-lobby-header bg-muted border-b border-border">
        {/* Identity and the two party-wide settings */}
        <div className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            {isLeader && party.status !== "ended" ? (
              <input
                type="text"
                defaultValue={party.name || ""}
                key={party.name || "unnamed"}
                maxLength={PARTY_NAME_MAX}
                placeholder={partyDisplayName(party)}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next !== (party.name || "")) void setName(party.id, next || null);
                }}
                className="h-10 w-full max-w-md rounded-lg border border-border bg-secondary/50 px-3 text-sm font-bold shadow-sm backdrop-blur"
              />
            ) : (
              <h3 className="text-lg font-bold">{partyDisplayName(party)}</h3>
            )}
            <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">
              <span className="capitalize">{party.status.replace("_", " ")}</span>
              <span>·</span>
              {/*
                The party's own maxSize is what the host asked for; the real
                limit is the platform's — the max free party size, and how much
                of the shared pool is left. Showing maxSize meant a party could
                read "1 / 8" while the pool had nothing to give it.
              */}
              <span className="flex items-center gap-1">
                <Users className="size-3" />{" "}
                {party.members.length} / {party.capacity?.cap ?? party.maxSize}
              </span>
              {Number.isInteger(party.capacity?.poolAvailable) ? (
                <>
                  <span>·</span>
                  <span className="tabular-nums">
                    {party.capacity.poolAvailable}{Number.isInteger(party.capacity.poolTotal) ? `/${party.capacity.poolTotal}` : ""} community slots free
                  </span>
                </>
              ) : null}
            </p>
            <PartyCapacityNote party={party} />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${window.location.origin}/party/${party.id}`);
                  setLinkCopied(true);
                  window.setTimeout(() => setLinkCopied(false), 3000);
                } catch {
                  setLinkCopied(false);
                }
              }}
              className="text-xs font-semibold text-primary hover:underline"
            >
              {linkCopied ? "Party link copied" : "Copy party link"}
            </button>
          </div>

          {isLeader && party.status !== "ended" && <button type="button" className="party-settings-toggle"
            aria-expanded={settingsOpen} aria-controls={`party-settings-${party.id}`}
            onClick={() => setSettingsOpen(value => !value)}>{settingsOpen ? "Hide party settings" : "Game & party settings"}<span aria-hidden="true">{settingsOpen ? "−" : "+"}</span></button>}
          <div id={`party-settings-${party.id}`} data-expanded={settingsOpen} className="party-settings flex flex-wrap gap-3 md:justify-end">
            {isLeader &&
              party.status !== "ended" &&
              party.hostModes &&
              party.hostModes.length > 1 &&
              !party.hosted?.roomCode && (
                <div className="w-44">
                  <label className="block text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">
                    Server Hosting
                  </label>
                  <PremiumSelect
                    value={party.hostMode || "native"}
                    onChange={(e) => void setHostMode(party.id, e.target.value)}
                  >
                    {party.hostModes.map((o) => (
                      <option key={o.mode} value={o.mode}>
                        {o.label}
                      </option>
                    ))}
                  </PremiumSelect>
                </div>
              )}

            {isLeader &&
              party.offersSavedWorlds &&
              party.status !== "ended" &&
              party.status !== "playing" &&
              party.status !== "launching" &&
              party.gameSlug && (
                <div className="w-56">
                  <label className="block text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">
                    World
                  </label>
                  <SavedWorldPicker
                    gameSlug={party.gameSlug}
                    value={party.savedWorldId}
                    disabled={worldBusy}
                    onChange={async (worldId) => {
                      setWorldBusy(true);
                      setWorldError(await setSavedWorld(party.id, worldId));
                      setWorldBusy(false);
                    }}
                  />
                  {worldError ? <p className="mt-1 text-xs text-destructive">{worldError}</p> : null}
                  {party.capacity?.source === "subscription" ? (
                    <label className="mt-2 flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={party.keepWorld === true}
                        disabled={worldBusy}
                        onChange={async (e) => {
                          setWorldBusy(true);
                          setWorldError(await setKeepWorld(party.id, e.target.checked));
                          setWorldBusy(false);
                        }}
                      />
                      <span>
                        Save this world
                        {party.keepWorld ? (
                          <span className="block text-muted-foreground">
                            Saved to your worlds. Worlds you don&apos;t play for{" "}
                            {party.capacity?.savedWorldRetentionDays ?? 30} days are deleted.
                          </span>
                        ) : null}
                      </span>
                    </label>
                  ) : null}
                </div>
              )}

            {isLeader && party.status !== "ended" && (
              <div className="w-44">
                <label className="block text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">
                  Who Can Play
                </label>
                <PremiumSelect
                  value={party.visibility}
                  onChange={(e) =>
                    void setVisibility(party.id, e.target.value as PartyPayload["visibility"])
                  }
                >
                  {PARTY_VISIBILITIES.filter((v) => v !== "event").map((v) => (
                    <option key={v} value={v}>
                      {PARTY_VISIBILITY_LABELS[v]}
                    </option>
                  ))}
                </PremiumSelect>
              </div>
            )}

            {isLeader && party.status !== "ended" && (
              <div className="w-44">
                <label className="block text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wide">
                  Multiplayer Type
                </label>
                <PremiumSelect
                  value={couchCoopFilter ? "couch" : "online"}
                  onChange={(e) => setCouchCoopFilter(e.target.value === "couch")}
                  title={
                    couchCoopFilter
                      ? "Showing couch co-op games only"
                      : "Showing all multiplayer games"
                  }
                >
                  <option value="online">Online</option>
                  <option value="couch">Couch</option>
                </PremiumSelect>
              </div>
            )}
          </div>
        </div>

        {/*
          * What the party is playing, beside whether it can. Both used to sit in
          * the same header row as the settings above — the game squeezed into a
          * narrow column and the install status stacked under two 176px
          * dropdowns, which is what made the panel read as three unrelated
          * widths.
          */}
        <div className="party-setup grid gap-4 border-t border-border p-4 md:grid-cols-2">
          <div className="min-w-0">
            {isLeader && party.status !== "ended" && !settingsOpen && <div className="party-mobile-game-summary">
              <small>Playing together</small><strong>{party.gameTitle || "Choose a game in party settings"}</strong>
              {party.editionSlug && <span>{party.gameSlug === "openra" ? openRaEditionName : party.configSync?.editionName || "Selected edition"}</span>}
            </div>}
            {/*
              * Available for as long as the party is alive, including while it
              * is playing: finishing one game and picking another is how a
              * party carries on, and changing the pick winds the party back to
              * forming server-side.
              */}
            {isLeader && party.status !== "ended" ? (
              <div data-expanded={settingsOpen} className="party-game-choice w-full md:max-w-[240px] space-y-2">
                <PartyGamePicker
                  games={partyGames}
                  selectedSlug={party.gameSlug || ""}
                  selectedTitle={party.gameTitle || party.gameSlug || ""}
                  onSelect={(slug) => void setGame(party.id, slug)}
                />
                {/*
                  A shorter list with no explanation reads as games having
                  disappeared; the leader cannot guess a member's OS is why.
                */}
                {requiredPlatformLabels.length > 1 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Showing games that run on {requiredPlatformLabels.join(" and ")} — everyone in
                    this party has to be able to play.
                  </p>
                ) : null}
{/*
                  Sits under the game, before anybody readies up, because the
                  host picker hides itself when there is only one mode — so
                  without this a couch party looks exactly like an online one
                  right up until Start Game.
                */}
                {couchMode ? (
                  <div className="mt-2 space-y-1">
                    <span className="inline-flex items-center rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-primary">
                      Online multiplayer · Connect
                    </span>
                  </div>
                ) : null}
                {party.gameSlug && !publicMode && !couchMode ? (
                  <PartyGameOnlineCount gameSlug={party.gameSlug} editionSlug={party.editionSlug} />
                ) : null}
                {/*
                  PartyConfigSync below already renders one of these per member
                  who is missing the game once nobody has a reference install
                  (referenceSource === "party") — that includes the viewer, so
                  showing this one too duplicated the exact same install card.
                  Once someone installs, referenceSource flips to "host" and
                  this one becomes the only source again.
                */}
                {party.gameSlug && party.configSync?.referenceSource !== "party" ? (
                  <PartyHostInstallPicker
                    key={`${party.id}:${party.gameSlug}:${party.editionSlug || ""}`}
                    partyId={party.id}
                    gameSlug={party.gameSlug}
                    editionSlug={party.editionSlug}
                  />
                ) : null}
                {party.gameSlug === "arma-cold-war-assault-remastered" && !publicMode && !couchMode ? <ArmaPartyContent party={party} /> : null}
                {party.gameSlug === "openra" ? (
                  <div className="mt-2 space-y-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-muted-foreground">Edition</span>
                      <PremiumSelect
                        value={party.editionSlug || "official"}
                        onChange={(e) => void setEdition(party.id, e.target.value || "official")}
                      >
                        {(openRaEditions || [{ slug: "official", name: "OpenRA (Official)" }]).map(
                          (ed) => (
                            <option key={ed.slug} value={ed.slug}>
                              {ed.name}
                            </option>
                          )
                        )}
                      </PremiumSelect>
                    </label>
                  </div>
                ) : null}
              </div>
            ) : hasGame ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Game
                </p>
                <p className="mt-1 text-sm font-semibold">{party.gameTitle || party.gameSlug}</p>
                {party.gameSlug === "openra" ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Edition: {openRaEditionName}
                  </p>
                ) : null}
                {!couchMode && party.hostModes && party.hostModes.length > 1 ? (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Host:{" "}
                    {/*
                      "My computer" is the hostMode option's own label, written
                      from the leader's point of view — showing it to everyone
                      else says the game runs on THEIR PC, which is only true
                      for the leader. Naming the actual person is correct for
                      every viewer.
                    */}
                    {party.hostMode === "self"
                      ? party.leaderUsername || "Party leader"
                      : party.hostModes.find((o) => o.mode === (party.hostMode || "native"))?.label ||
                        (party.hostMode === "public" ? "Public server" : "PlayBound server")}
                  </p>
                ) : null}
{/*
                  Sits under the game, before anybody readies up, because the
                  host picker hides itself when there is only one mode — so
                  without this a couch party looks exactly like an online one
                  right up until Start Game.
                */}
                {couchMode ? (
                  <div className="mt-2 space-y-1">
                    <span className="inline-flex items-center rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-primary">
                      Online multiplayer · Connect
                    </span>
                  </div>
                ) : null}
                {party.gameSlug && !publicMode && !couchMode ? (
                  <PartyGameOnlineCount gameSlug={party.gameSlug} editionSlug={party.editionSlug} />
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                The leader hasn&apos;t picked a game yet.
              </p>
            )}
          </div>

          {session?.user && party.gameSlug ? (
            <div className="min-w-0">
              <PartyConfigSync
                partyId={party.id}
                gameSlug={party.gameSlug}
                editionSlug={party.editionSlug}
                currentUserId={session.user.id}
              />
            </div>
          ) : null}
        </div>

        {/*
          * Full width, and last: this is the step after ready-up, so it reads in
          * the order it is done rather than as a footnote beside the game.
          */}
        {publicMode && party.gameSlug ? (
          <div className="border-t border-border p-4">
            {party.publicServer?.accessId && party.visibility==="friends" && (isLeader ?
              <p className="mb-2 text-sm">Review guest requests in the launcher under Orbit → Game access for friends → View access.</p> :
              <OrbitGuestAccess key={party.publicServer.accessId} party={party.id} accessId={party.publicServer.accessId}/>)}
            <PartyPublicServerPicker
              partyId={party.id}
              gameSlug={party.gameSlug}
              editionSlug={party.editionSlug}
              selectedId={party.publicServer?.id}
              selectedName={party.publicServer?.name || party.hosted?.name}
              selectedHost={party.publicServer?.host || party.hosted?.host}
              selectedPort={party.publicServer?.port || party.hosted?.port}
              gate={publicServerGate}
            />
          </div>
        ) : null}

        {/*
          * Server controls for a PlayBound-hosted room. Renders nothing unless
          * the party actually has one this game declares settings for, so it
          * stays absent for self-hosted, public and non-hostable parties.
          */}
        {party.gameSlug ? (
          <div className="party-setup border-t border-border p-4 space-y-2">
            {/*
              The prompt the launcher shows. A host who has not started the room
              has no reason to guess that now is the moment to set the map and
              slots, and the panel alone does not say so. The lead sentence is
              the launcher's, resolved server-side; the tail differs because
              these controls are on the page rather than behind an overlay
              chord.
            */}
            {actions.serverControl ? (
              <p className="text-xs text-muted-foreground">
                {actions.serverControl.lead} — {actions.serverControl.webTail}
              </p>
            ) : null}
            <PartyServerSettings partyId={party.id} />
          </div>
        ) : null}
      </div>

      {/* Actions */}
      <div id={`party-actions-${party.id}`} className="party-action-bar p-4 bg-muted/50 border-t border-border flex flex-wrap items-center gap-3 justify-between">
        <div className="party-primary-actions flex flex-wrap gap-3 min-w-0">
          {actions.ready.visible && (
            <button
              disabled={!actions.ready.enabled}
              onClick={() => void setReady(party.id, !isReady)}
              className={partyButtonClass(actions.ready.tone)}
              title={actions.ready.title || undefined}
            >
              <PartyActionIconView icon={actions.ready.icon} />
              {actions.ready.label}
            </button>
          )}

          {me && party.selection && party.status!=="ended" &&
            <SendToPC key={party.selection} target={{partyId:party.id,selection:party.selection}} title={party.name || party.gameTitle || "Your party"}/>}
          {actions.join.visible && (desktop || !inPreview("navigation") || joinOpensBrowser || (couchMode && !isLeader)) && (
            <div className="flex flex-col gap-1">
              {!joinOpensBrowser || waitForHostedRoom ? (
                <button
                  type="button"
                  disabled={joining || !actions.join.enabled}
                  onClick={(e) => handleJoinGame(e)}
                  className={partyButtonClass(actions.join.tone)}
                  title={actions.join.title || undefined}
                >
                  <PartyActionIconView icon={actions.join.icon} />
                  {joining ? "Checking party…" : actions.join.label}
                </button>
              ) : (
                <a
                  href={joinHref || "#"}
                  target={joinOpensBrowser ? "_blank" : undefined}
                  rel={joinOpensBrowser ? "noopener noreferrer" : undefined}
                  aria-disabled={!actions.join.enabled}
                  title={actions.join.title || undefined}
                  onClick={(e) => {
                    if (!actions.join.enabled) {
                      e.preventDefault();
                      return;
                    }
                    handleJoinGame(e);
                  }}
                  className={partyButtonClass(
                    actions.join.tone,
                    actions.join.enabled ? "" : "pointer-events-none opacity-50"
                  )}
                >
                  <PartyActionIconView icon={actions.join.icon} />
                  {actions.join.label}
                </a>
              )}
              {party.hosted?.roomCode ? (
                <p className="text-xs text-primary font-mono font-bold">
                  Room Code: {party.hosted.roomCode}
                </p>
              ) : joinUrl && !serverAddress ? (
                <p className="text-xs text-muted-foreground font-mono">
                  {party.hosted?.host}:{party.hosted?.port}
                </p>
              ) : null}
              {!joinOpensBrowser && (
                <p className="text-xs text-muted-foreground">
                  Nothing happened?{" "}
                  <Link
                    href="/launcher"
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <HardDriveDownload className="size-3" /> Get the PlayBound launcher
                  </Link>
                </p>
              )}
            </div>
          )}

          {/*
            The "starting" and "failed" notes come from actions.notes, rendered
            with the rest of them below, so this panel and the launcher's show
            the same set in the same order.
          */}

          {serverAddress && (
            <div className="party-endpoint flex items-center gap-2 self-center text-xs text-muted-foreground bg-secondary/50 px-2.5 py-1 rounded-md border border-border/50">
              <span className="font-semibold text-foreground/80">Server</span>
              <span className="font-mono font-medium text-foreground select-all">{serverAddress}</span>
              <button
                type="button"
                onClick={async (e) => {
                  const target = e.currentTarget;
                  try {
                    await navigator.clipboard.writeText(serverAddress);
                    target.textContent = "Copied!";
                  } catch {
                    target.textContent = "Select IP";
                    const node = target.previousElementSibling;
                    if (node) window.getSelection()?.selectAllChildren(node);
                  }
                  setTimeout(() => {
                    target.textContent = "Copy IP";
                  }, 2000);
                }}
                className="px-2 py-1 rounded text-xs font-semibold bg-primary/15 hover:bg-primary/25 text-primary cursor-pointer transition-colors"
                title="Copy server IP address"
              >
                Copy IP
              </button>
            </div>
          )}

          {publicMode &&
            party.hosted?.enabled &&
            party.hosted.status !== "ready" &&
            canJoinGame && (
              <p className="text-xs text-muted-foreground self-center">
                Now pick a server under <span className="font-semibold">Public server</span> above.
              </p>
            )}

          {party.hosted?.enabled && party.hosted.status === "failed" && (
            <div className="flex items-center gap-2 self-center text-xs text-destructive select-text">
              <span>{party.hosted.error || "Could not start the PlayBound server."}</span>
              <button
                type="button"
                onClick={(e) => {
                  const target = e.currentTarget;
                  const text = party.hosted?.error || "Could not start the PlayBound server.";
                  void navigator.clipboard?.writeText(text);
                  target.textContent = "Copied!";
                  setTimeout(() => {
                    target.textContent = "Copy";
                  }, 2000);
                }}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-destructive/15 hover:bg-destructive/25 text-destructive cursor-pointer transition-colors"
                title="Copy error to clipboard"
              >
                Copy
              </button>
            </div>
          )}

          {party.inGameSteps && party.inGameSteps.length > 0 && (
            <div className="w-full space-y-1 self-start">
              <p className="text-xs font-semibold">Join each other in-game</p>
              <ol className="text-xs text-muted-foreground list-decimal list-inside space-y-1">
                {party.inGameSteps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
          )}

          {party.hosted?.enabled &&
            Array.isArray(party.hosted.steps) &&
            party.hosted.steps.length > 0 && (
              <ol className="w-full text-xs text-muted-foreground list-decimal list-inside space-y-0.5 self-start">
                {party.hosted.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}

          {couchMode &&
            actions.couch &&
            (actions.couch.status === "ready" && actions.couch.joinCode ? (
              <div className="w-full space-y-2 self-start">
                <p className="text-sm font-semibold">
                  Join couch co-op · code {actions.couch.joinCode}
                </p>
                <p className="text-xs text-muted-foreground">
                  Open the game view in a separate window (keyboard &amp; mouse by default). Phones
                  can use <strong>playbound.club/c</strong> with the code.
                </p>
                <div className="flex flex-wrap gap-2">
                  {actions.couch.joinUrl || actions.couch.joinCode ? (
                    <button
                      type="button"
                      className={partyButtonClass("primary")}
                      onClick={() => {
                        let base =
                          actions.couch!.joinUrl ||
                          `https://playbound.club/c/${actions.couch!.joinCode}`;
                        try {
                          const u = new URL(base);
                          if (u.protocol === "http:") {
                            u.protocol = "https:";
                            base = u.toString();
                          }
                        } catch {
                          if (base.startsWith("http://")) base = `https://${base.slice(7)}`;
                        }
                        const sep = base.includes("?") ? "&" : "?";
                        const url = `${base}${sep}view=game`;
                        const w = Math.max(1024, Math.floor(window.screen.availWidth * 0.92));
                        const h = Math.max(640, Math.floor(window.screen.availHeight * 0.92));
                        window.open(
                          url,
                          "playbound-game-view",
                          `popup=yes,noopener,noreferrer,width=${w},height=${h},left=40,top=20`
                        );
                      }}
                    >
                      Open game view
                    </button>
                  ) : null}
                  {actions.couch.joinCode ? (
                    <button
                      type="button"
                      className={partyButtonClass("secondary")}
                      onClick={() => {
                        void navigator.clipboard?.writeText(actions.couch!.joinCode || "");
                      }}
                    >
                      Copy code
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              actions.couch.status === "failed" ? <p className={partyNoteClass("error")}>{actions.couch.note}</p> : null
            ))}

          {/*
            Hosted and LAN notes, resolved server-side. The launcher renders the
            same list in the same order from the same field.
          */}
          {actions.notes.map((note) => note.install ? (
            <InstallProgressBar key="install" install={note.install} className="w-full max-w-md" />
          ) : (
            <p key={`${note.tone}:${note.text}`} className={partyNoteClass(note.tone)}>
              {note.text}
            </p>
          ))}

        </div>

        <div className="party-secondary-actions ml-auto flex flex-wrap items-center justify-end gap-3">
          {party.nativeVoice && (
            <button type="button" disabled={voiceBusy} title="Join muted, watch or share a screen" onClick={() => openPartyVoice(party.id)}
              className="flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              <Phone className="size-3.5" /> Join voice
            </button>
          )}
          {party.nativeVoice === false && isLeader && party.status !== "ended" && (
            <button type="button" disabled={voiceBusy} onClick={() => void enableVoice()}
              className="rounded-md border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50">
              Enable voice
            </button>
          )}
          {party.nativeVoice === undefined && party.status !== "ended" && (party.voiceEnabled || party.discord.inviteUrl || party.discord.voiceChannelId) ? (
            <button
              type="button"
              disabled={voiceBusy}
              onClick={() => void handleLaunchVoice()}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#5865F2]/10 text-[#5865F2] hover:bg-[#5865F2]/20 text-sm font-semibold transition-colors disabled:opacity-50"
            >
              <Phone className="size-3.5" /> {voiceBusy ? "Opening…" : "Open Discord"}
            </button>
          ) : null}

          <button
            onClick={() => {
              if (isLeader && party.members.length === 1) void endParty(party.id);
              else void leaveParty(party.id);
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-md text-destructive hover:bg-destructive/10 text-sm font-medium transition-colors"
          >
            <LogOut className="size-3.5" />
            {isLeader && party.members.length === 1 ? "End Party" : "Leave"}
          </button>
        </div>
        {voiceError ? (
          <p className="w-full text-xs text-destructive">{voiceError}</p>
        ) : null}
      </div>
      {/* Members */}
      <div id={`party-members-${party.id}`} className="party-members p-4 space-y-2">
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Members</h4>
        <ul className="pb-players">
          {party.members.map((m) => (
            <li key={m.userId} data-ready={m.ready} className="flex items-center justify-between p-2 rounded-md hover:bg-secondary/40">
              <div className="flex items-center gap-3">
                <div className={`size-8 rounded-full flex items-center justify-center font-bold text-xs ${m.ready ? 'bg-green-500/20 text-green-600' : 'bg-muted'}`}>
                  <PlayerPicture username={m.username} image={m.image} />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm flex items-center gap-1.5">
                    <span className="truncate" title={m.username}>{m.username}<MultiPassBadge name={m.username}/></span>
                    {m.role === "leader" && <Crown className="size-3.5 text-primary" />}
                    {m.userId === userId && <span className="text-xs text-muted-foreground font-normal">(You)</span>}
                  </p>
                  {!party.campaign && <p className="pb-member-state">{m.ready ? "Ready" : "Not ready"}</p>}
                  {fileStatus.get(m.userId)&&<p className="pb-member-files">{fileStatus.get(m.userId)}</p>}
                </div>
              </div>

              {isLeader && m.userId !== userId && (
                <div className="flex gap-2">
                  <button onClick={() => void transferLeadership(party.id, m.userId)} className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground" title="Make Leader" aria-label={`Make ${m.username} party leader`}>
                    <Crown className="size-4" />
                  </button>
                  <button onClick={() => void removeMember(party.id, m.userId)} className="p-1.5 rounded-md hover:bg-destructive/20 text-muted-foreground hover:text-destructive" title="Kick" aria-label={`Remove ${m.username} from party`}>
                    <X className="size-4" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <PartyChat
        partyId={party.id}
        inviteUrl={party.discord?.inviteUrl}
      />
      <DiscordLinkPrompt
        open={discordPrompt.open}
        inviteUrl={discordPrompt.inviteUrl}
        onClose={() => setDiscordPrompt({ open: false, inviteUrl: null })}
      />
    </div>
  );
}

/**
 * Why this party can or cannot grow, and where Crew stands.
 *
 * "Full" means different things: the party may be at its size, a subscriber's
 * boost may be in use elsewhere, or everyone else may simply be playing right
 * now. Each gets its own sentence, and a full party with no subscriber in it
 * is the one place an invitation to subscribe actually helps.
 */
function PartyCapacityNote({ party }: { party: PartyPayload }) {
  const cap = party.capacity;
  // Older payloads in a client store predate this field; say nothing.
  if (!cap) return null;
  const boost = cap.boost;
  const extra = boost?.extraSeats ?? Math.max(0, (boost?.seats ?? 0) - (cap.multiPassSeats ?? 0));
  const friends = extra === 1 ? "friend" : "friends";
  const lines: React.ReactNode[] = [];

  if (cap.source === "subscription") {
    lines.push(
      <p key="source" className="text-xs text-muted-foreground">
        Hosted on a PlayBound Hosting subscription · {cap.baseSeats} slots
      </p>
    );
  }

  if (multiPassPublic && cap.multiPassSeats) {
    lines.push(<p key="pass" className="text-xs font-semibold text-primary">Multi Pass · {Math.min(cap.multiPassSeats, cap.capacity)} guaranteed party slots</p>);
  } else if (multiPassPublic && !cap.seatsRemaining && cap.source !== "subscription") {
    lines.push(<a key="pass" href="/multi-pass" className="text-xs underline">Need more seats? Explore Multi Pass</a>);
  }
  if (boost?.state === "active" && extra > 0) {
    lines.push(
      <p key="boost" className="flex items-center gap-1 text-xs font-semibold text-primary">
        <CrewMark className="size-5 shrink-0" /> Crew active
        <span className="font-normal text-muted-foreground">
          · {boost.holderUsername || "A subscriber"}<MultiPassBadge name={boost.holderUsername}/> raised the party limit by {extra}
        </span>
      </p>
    );
  } else if (boost?.state === "available" && extra > 0) {
    lines.push(
      <p key="boost" className="flex items-center gap-1 text-xs text-primary">
        <CrewMark className="size-5 shrink-0" /> Crew available · Bring up to {extra} more {friends} when community slots are free.
      </p>
    );
  }

  if (cap.seatsRemaining <= 0) {
    if (boost?.state === "busy" && extra > 0) {
      lines.push(
        <p key="full" className="text-xs text-amber-600 dark:text-amber-500">
          Community hosting is busy, so Crew can&apos;t add slots right now. Host on your PC, find a server, or try
          again shortly.
        </p>
      );
    } else if (boost?.state === "elsewhere" && extra > 0) {
      lines.push(
        <p key="full" className="text-xs text-muted-foreground">
          Party full. Crew is already in use in another party on this hosting plan.
        </p>
      );
    } else if (cap.atHardCap && cap.capIsFreeLimit) {
      lines.push(
        <p key="full" className="text-xs text-muted-foreground">
          Party full. Arena subscribers can bring up to {extra} more {friends} with Crew when community slots are free.{" "}
          <Link href="/hosting" className="font-semibold text-primary hover:underline">
            Explore Hosting
          </Link>
        </p>
      );
    } else if (cap.atHardCap) {
      lines.push(
        <p key="full" className="text-xs text-muted-foreground">
          This party is full at {cap.cap} players.
        </p>
      );
    } else {
      lines.push(
        <p key="full" className="text-xs text-amber-600 dark:text-amber-500">
          All community party slots are in use right now. Someone leaving a party frees one up.
        </p>
      );
    }
  }

  return lines.length ? <div className="space-y-0.5">{lines}</div> : null;
}

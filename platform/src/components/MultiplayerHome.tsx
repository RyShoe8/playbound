"use client";
import { showParty } from "@/components/friends/PartyWorkspace";
import { PartySchedule } from "./events/PartySchedule";
import { RoomDirectory } from "./RoomDirectory";
import { WorkspaceSections, useWorkspaceSection } from "@/components/shell/WorkspaceSections";
import { inPreview } from "@/lib/preview";
import { pageHref } from "@/lib/designPreview";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Swords,
  Users,
  Server,
  Radio,
  Plus,
  X,
  ArrowRight,
} from "@/components/icons";
import { usePartyStore } from "@/stores/partyStore";
import { useRouter } from "next/navigation";
import { CreatePartyPanel } from "@/components/friends/CreatePartyPanel";
import { MultiplayerFriendsSection } from "@/components/MultiplayerFriendsSection";
import { PlayAvailabilityPanel } from "@/components/friends/PlayAvailabilityPanel";
import { LookingToPartyCount } from "@/components/LookingToPartyCount";
import { MultiplayerOpenParties } from "@/components/MultiplayerOpenParties";
import { MultiplayerEvents, type PlatformEvent } from "@/components/MultiplayerEvents";
import { GlobalServerBrowser } from "@/components/GlobalServerBrowser";
import type { PublicPartyPayload } from "@/lib/playTogether/party";
import type {
  MultiplayerActivityResponse,
} from "@/lib/multiplayer/activity";
import { cn } from "@/lib/utils";

type Props = {
  installedGameSlugs: string[];
  installedModSlugs: string[];
  signedIn: boolean;
  roomOffers?: boolean;
  roomsEnabled?: boolean;
  allowedSlugs?: string[] | null;
  initialActivity?: MultiplayerActivityResponse | null;
  initialParties?: PublicPartyPayload[];
  initialEvents?: PlatformEvent[];
};

export function MultiplayerHome({
  installedGameSlugs,
  installedModSlugs,
  signedIn,
  roomOffers = false,
  roomsEnabled = false,
  allowedSlugs,
  initialActivity,
  initialParties,
  initialEvents,
}: Props) {
  const { activeParty } = usePartyStore();
  const searchParams = useSearchParams();
  const queryTab = searchParams.get("tab");

  // Activity aggregation state — pre-hydrated instantly from server cache
  const [activityData, setActivityData] = useState<MultiplayerActivityResponse | null>(
    initialActivity || null
  );

  // Old ?tab=servers / ?game= links now just land on the server browser.
  const redesign=inPreview("party");
  const directServer=queryTab==="servers" || Boolean(searchParams.get("game"));
  const section=useWorkspaceSection("play",directServer?"servers":queryTab==="events"?"schedule":roomsEnabled?"rooms":undefined, roomsEnabled);
  const wantsServers = directServer && (!redesign || section==="servers");

  // Create party drawer
  const partyRouter = useRouter();
  const [createPartyOpen, setCreatePartyOpen] = useState(
    signedIn && searchParams.get("startParty") === "1"
  );
  const allowedGame = (slug:string|null) => slug && allowedSlugs?.includes(slug) ? slug : undefined;
  const selectedGameForParty = allowedGame(searchParams.get("partyGame"));
  const freeNow = roomOffers ? allowedGame(searchParams.get("freeNow")) : undefined;

  useEffect(() => {
    if ((searchParams.get("startParty") === "1" || freeNow) && !signedIn) {
      partyRouter.replace(`/login?callbackUrl=${encodeURIComponent(pageHref("/multiplayer?" + searchParams.toString()))}`);
    }
  }, [searchParams, signedIn, freeNow, partyRouter]);

  // Looking to party state
  const [ltpDrawerOpen, setLtpDrawerOpen] = useState(Boolean(signedIn && freeNow && !activeParty));
  const [ltpActive, setLtpActive] = useState(false);
  const [ltpSelectedSlugs, setLtpSelectedSlugs] = useState<string[]>(freeNow ? [freeNow] : []);
  const [ltpBusy, setLtpBusy] = useState(false);
  const [ltpSearchQuery, setLtpSearchQuery] = useState("");
  const [installedOnly, setInstalledOnly] = useState(false);
  const installedSet = useMemo(() => new Set(installedGameSlugs || []), [installedGameSlugs]);

  const serverBrowserRef = useRef<HTMLDivElement>(null);

  // Load activity aggregation
  const loadActivity = useCallback(async () => {
    try {
      const res = await fetch("/api/multiplayer/activity");
      if (!res.ok) return;
      const data: MultiplayerActivityResponse = await res.json();
      setActivityData(data);
    } catch (err) {
      console.error("Failed to load multiplayer activity:", err);
    }
  }, []);

  // The server-side snapshot is the page's data; no background polling.
  useEffect(() => {
    if (initialActivity?.games.length) return;
    const initialTimer = setTimeout(() => void loadActivity(), 0);
    return () => clearTimeout(initialTimer);
  }, [loadActivity, initialActivity]);

  useEffect(() => {
    if (!wantsServers) return;
    const timer = setTimeout(() => serverBrowserRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    return () => clearTimeout(timer);
  }, [wantsServers]);

  // Check viewer's own Looking to Party state
  useEffect(() => {
    if (!signedIn) return;
    async function checkMyLtp() {
      try {
        const res = await fetch("/api/play-together");
        if (!res.ok) return;
        const data = await res.json();
        const myLfg = data.myLfg;
        setLtpActive(Boolean(myLfg?.active));
        const saved:string[] = Array.isArray(myLfg?.gameSlugs)
            ? myLfg.gameSlugs
            : myLfg?.gameSlug
            ? [myLfg.gameSlug]
            : [];
        setLtpSelectedSlugs(freeNow ? [...new Set([freeNow,...saved])] : saved);
      } catch (err) {
        console.error("Failed to check Looking to Party status:", err);
      }
    }
    checkMyLtp();
  }, [signedIn,freeNow]);

  // Toggle or update Looking to Party
  async function handleToggleLtp(slugs: string[]) {
    if (!signedIn) {
      partyRouter.push(`/login?callbackUrl=${encodeURIComponent(pageHref("/multiplayer"))}`);
      return;
    }
    setLtpBusy(true);
    try {
      if (slugs.length === 0 && ltpActive) {
        const res = await fetch("/api/presence/lfg", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: false }),
        });
        if (res.ok) {
          setLtpActive(false);
          setLtpSelectedSlugs([]);
          setLtpDrawerOpen(false);
        }
      } else {
        const res = await fetch("/api/presence/lfg", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: true, gameSlugs: slugs }),
        });
        if (res.ok) {
          setLtpActive(true);
          setLtpSelectedSlugs(slugs);
          setLtpDrawerOpen(false);
        }
      }
      void loadActivity();
    } catch (err) {
      console.error("Failed to update Looking to Party:", err);
    } finally {
      setLtpBusy(false);
    }
  }

  const gamesList = useMemo(() => activityData?.games || [], [activityData]);

  // Available games for LTP picker, sorting installed games first
  const ltpAvailableGames = useMemo(() => {
    const q = ltpSearchQuery.trim().toLowerCase();
    const filtered = gamesList.filter((g) => {
      if (!q) return true;
      return (
        g.gameTitle.toLowerCase().includes(q) ||
        g.genre?.toLowerCase().includes(q) ||
        g.tags?.some((t) => t.toLowerCase().includes(q))
      );
    });

    return filtered.sort((a, b) => {
      const aInstalled = installedSet.has(a.gameSlug) ? 1 : 0;
      const bInstalled = installedSet.has(b.gameSlug) ? 1 : 0;
      if (aInstalled !== bInstalled) {
        return bInstalled - aInstalled; // Installed games first!
      }
      return a.gameTitle.localeCompare(b.gameTitle);
    });
  }, [gamesList, ltpSearchQuery, installedSet]);

  const summary = activityData?.summary || {
    totalServerPlayers: 0,
    totalServersOnline: 0,
    totalOpenParties: 0,
    totalUsersLooking: 0,
  };

  return (
    <div className="new-multiplayer space-y-8 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="new-multiplayer-heading relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-br from-card via-card/90 to-primary/5 p-6 sm:p-8 shadow-2xl backdrop-blur-md">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
              <Swords className="size-3.5" />
              <span>Multiplayer Hub</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">
              {redesign?"Play together":"Multiplayer"}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              Got a group? Start a party and send everyone the link. Flying solo? Join an open party, find a busy server or let people know when you’re free.
            </p>
          </div>

          {/* Quick CTAs */}
          {!activeParty && <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (!signedIn) {
                  partyRouter.push(`/login?callbackUrl=${encodeURIComponent(pageHref("/multiplayer"))}`);
                  return;
                }
                setCreatePartyOpen((v) => !v);
                setLtpDrawerOpen(false);
              }}
              className="inline-flex items-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground shadow-lg shadow-primary/20 hover:brightness-110 active:scale-95 transition-all"
            >
              <Plus className="size-4" />
              {createPartyOpen ? "Close Party Panel" : "Start Party"}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!signedIn) {
                  partyRouter.push(`/login?callbackUrl=${encodeURIComponent(pageHref("/multiplayer"))}`);
                  return;
                }
                setLtpDrawerOpen((v) => !v);
                setCreatePartyOpen(false);
              }}
              className={cn(
                "inline-flex items-center gap-2 rounded-2xl border px-5 py-3 text-sm font-extrabold shadow-sm active:scale-95 transition-all",
                ltpActive
                  ? "border-amber-500/50 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                  : "border-border bg-secondary hover:bg-secondary/80 text-foreground"
              )}
            >
              <Radio className={cn("size-4", ltpActive && "animate-pulse text-amber-400")} />
              {roomOffers ? (ltpActive ? "Free now · Active" : "Free now") : (ltpActive ? "Looking to Party (Active)" : "Looking to Party")}
            </button>
          </div>}
        </div>

        {/* Real-time Summary Stat Bar */}
        <div className="new-multiplayer-stats relative z-10 mt-6 pt-6 border-t border-border/50 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border/40 bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold">
              <Server className="size-3.5 text-cyan-400" />
              <span>Players online</span>
            </div>
            <div className="mt-1 text-xl font-black text-foreground">
              {activityData?.games.length ? summary.totalServerPlayers.toLocaleString() : "—"}
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold">
              <Users className="size-3.5 text-primary" />
              <span>Open parties</span>
            </div>
            <div className="mt-1 text-xl font-black text-primary">
              {activityData?.games.length ? summary.totalOpenParties : "—"}
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold">
              <Radio className="size-3.5 text-amber-400" />
              <span>Looking to party</span>
            </div>
            <div className="mt-1 text-xl font-black text-amber-400">
              <Link href="/looking-to-party" className="hover:underline" aria-label="View users looking to party"><LookingToPartyCount initialCount={activityData?.games.length ? summary.totalUsersLooking : undefined} /></Link>
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold">
              <Server className="size-3.5 text-muted-foreground" />
              <span>Servers online</span>
            </div>
            <div className="mt-1 text-xl font-black text-muted-foreground">
              {activityData?.games.length ? summary.totalServersOnline.toLocaleString() : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Active Party Notice */}
      {!redesign && activeParty && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-primary/50 bg-primary/10 p-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold text-xs">
              PARTY
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">
                You are in an active party for {activeParty.gameTitle || activeParty.gameSlug || "Game"}
              </p>
              <p className="text-xs text-muted-foreground">
                {activeParty.members?.length || 1} / {activeParty.maxSize} players • Status: {activeParty.status}
              </p>
            </div>
          </div>
          <Link
            href={`/party/${activeParty.id}`}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:brightness-110 flex items-center gap-1.5"
          >
            Open Party View
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}

      {/* Expandable: Create Party Drawer */}
      {createPartyOpen && !activeParty && (
        <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-xl animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="flex items-center justify-between pb-4 border-b border-border/60 mb-4">
            <div>
              <h2 className="text-lg font-bold text-foreground">Start a PlayBound Party</h2>
              <p className="text-xs text-muted-foreground">
                Parties coordinate players, sync game editions & mods, and launch directly together into servers or host sessions.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close party panel"
              onClick={() => setCreatePartyOpen(false)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <CreatePartyPanel
            gameSlug={selectedGameForParty}
            onCreated={(id) => {
              setCreatePartyOpen(false);
              if (redesign) showParty("/friends?party="+encodeURIComponent(id));
              else partyRouter.push(`/friends?party=${encodeURIComponent(id)}`);
            }}
          />
        </div>
      )}

      {/* Expandable: Looking to Party Drawer */}
      {ltpDrawerOpen && !activeParty && (
        <div className="rounded-2xl border border-amber-500/40 bg-card p-6 shadow-xl animate-in fade-in slide-in-from-top-4 duration-200 space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-border/60">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                <Radio className="size-3" />
                Looking to Party Matchmaking
              </div>
              <h2 className="text-lg font-bold text-foreground mt-1">
                What games do you want to play right now?
              </h2>
              <p className="text-xs text-muted-foreground">
                Your PlayBound username and game picks appear in #find-players on the PlayBound Discord for up to an hour. You can hide your name in Friends → Privacy. Signed-in players can also see your installed games. {roomOffers ? "Pick games for public room suggestions." : "Pick games to find other players."}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close matchmaking panel"
              onClick={() => setLtpDrawerOpen(false)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Selected Games Chips */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-muted-foreground">
              Selected ({ltpSelectedSlugs.length}):
            </div>
            <div className="flex flex-wrap gap-2">
              {ltpSelectedSlugs.length === 0 ? (
                <span className="text-xs text-muted-foreground italic">
                  No specific games selected
                </span>
              ) : (
                ltpSelectedSlugs.map((slug) => {
                  const game = gamesList.find((g) => g.gameSlug === slug);
                  return (
                    <span
                      key={slug}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-500/30 px-3 py-1 text-xs font-bold text-amber-300"
                    >
                      {game?.gameTitle || slug}
                      <button
                        type="button"
                        onClick={() =>
                          setLtpSelectedSlugs((prev) => prev.filter((s) => s !== slug))
                        }
                        className="rounded-full hover:bg-amber-500/40 p-0.5"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Game Selection Search */}
          <div className="space-y-2">
            <input
              type="search"
              placeholder="Search multiplayer games to add…"
              value={ltpSearchQuery}
              onChange={(e) => setLtpSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-secondary/50 px-4 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30"
            />
            <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1">
              {ltpAvailableGames
                .slice(0, 32)
                .map((g) => {
                  const isSelected = ltpSelectedSlugs.includes(g.gameSlug);
                  const isInstalled = installedSet.has(g.gameSlug);
                  return (
                    <button
                      key={g.gameSlug}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setLtpSelectedSlugs((prev) =>
                            prev.filter((s) => s !== g.gameSlug)
                          );
                        } else {
                          setLtpSelectedSlugs((prev) => [...prev, g.gameSlug]);
                        }
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all",
                        isSelected
                          ? "bg-amber-500 text-black font-bold"
                          : isInstalled
                          ? "border border-emerald-500/40 bg-emerald-500/10 text-foreground hover:bg-emerald-500/20"
                          : "border border-border bg-secondary text-foreground hover:bg-secondary/80 disabled:opacity-40"
                      )}
                      title={isInstalled ? `Installed · ${g.gameTitle}` : g.gameTitle}
                    >
                      {isInstalled && !isSelected && (
                        <span className="size-1.5 rounded-full bg-emerald-400 inline-block" title="Installed" />
                      )}
                      <span>{g.gameTitle}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex items-center justify-between pt-3 border-t border-border/50">
            <span className="text-xs text-muted-foreground">
              Search expires automatically after 60 minutes.
            </span>
            <div className="flex items-center gap-2">
              {ltpActive && (
                <button
                  type="button"
                  disabled={ltpBusy}
                  onClick={() => handleToggleLtp([])}
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs font-bold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                >
                  Stop Looking
                </button>
              )}
              <button
                type="button"
                disabled={ltpBusy}
                onClick={() => handleToggleLtp(ltpSelectedSlugs)}
                className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-black hover:brightness-110 disabled:opacity-50"
              >
                {ltpBusy
                  ? "Saving…"
                  : ltpActive
                  ? "Update Looking Status"
                  : "Start Looking to Party"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live & starting-soon events replace the old All Activity / Games / Server Browser / Events tabs. */}
      {redesign && <WorkspaceSections area="play" active={section} rooms={roomsEnabled}/>}
      {redesign && roomsEnabled && section==="rooms" && <RoomDirectory
        partyId={activeParty?.id} onLooking={signedIn ? () => setLtpDrawerOpen(true) : undefined}
      />}
      {redesign ? section === "schedule" && <PartySchedule /> : <MultiplayerEvents initialEvents={initialEvents} />}

      <div data-play-view={redesign?section:undefined} className="new-multiplayer-layout space-y-8">


        {!redesign && <aside className="new-multiplayer-friends space-y-4"><MultiplayerFriendsSection
          signedIn={signedIn}
          onJoinLtpWithFriend={(friendSlugs) => {
            setLtpSelectedSlugs(friendSlugs);
            setLtpDrawerOpen(true);
          }}
        />

        {signedIn && <PlayAvailabilityPanel compact />}
        </aside>}
        <div hidden={redesign && section!=="parties"} className="new-multiplayer-parties"><MultiplayerOpenParties
          signedIn={signedIn}
          initialParties={initialParties}
          installedGameSlugs={installedGameSlugs}
          installedOnly={installedOnly}
          onStartParty={redesign ? undefined : () => {
            setCreatePartyOpen(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />

        </div>
        <div hidden={redesign && section!=="servers"} ref={serverBrowserRef} className="new-multiplayer-servers">
          <h2 className="sr-only">Live community and dedicated servers</h2>
          {(!redesign || section!=="rooms") && <GlobalServerBrowser
            installedGameSlugs={installedGameSlugs}
            installedModSlugs={installedModSlugs}
            signedIn={signedIn}
            roomOffers={roomOffers}
            allowedSlugs={allowedSlugs}
            installedOnly={installedOnly}
            onInstalledOnlyChange={setInstalledOnly}
          />}
        </div>
      </div>
    </div>
  );
}

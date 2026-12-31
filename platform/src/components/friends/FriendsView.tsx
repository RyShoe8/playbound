"use client";
import { WorkspaceSections, useWorkspaceSection } from "@/components/shell/WorkspaceSections";
import { watchInvites, type PlayInvite, compatibleGames, leadAction, requestCards, type WindowRow } from "../../../public/library-owned/friendDirectory.mjs";
import "../../../public/library-owned/friendDirectory.css";
import { supportsLauncherParty } from "@/lib/multiplayer/support";

import {MultiPassBadge} from "@/components/MultiPassBadge";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useFriendsStore, type FriendUser } from "@/stores/friendsStore";
import { AddFriends } from "@/components/friends/AddFriends";
import { FriendInviteClaim } from "@/components/friends/FriendInviteClaim";
import { FriendsUpcomingEvents } from "@/components/events/FriendsUpcomingEvents";

import { Globe2, LogIn, PartyPopper, Users, X } from "@/components/icons";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { telemetry } from "@/lib/telemetry";
import { usePartyStore, refreshPartyAndFriends } from "@/stores/partyStore";
import { PartyView, type PartyGameOption } from "@/components/friends/PartyView";
import { PartyDiscovery } from "@/components/friends/PartyDiscovery";

import { CreatePartyPanel } from "@/components/friends/CreatePartyPanel";
import { PopoutButton } from "@/components/friends/PopoutButton";
import { Checkbox } from "@/components/ui/Checkbox";
import { PlayAvailabilityPanel } from "@/components/friends/PlayAvailabilityPanel";

/** Signed-out pitch on /friends. Mirrored in launcher/renderer/views/friends.js. */
const ANON_FRIENDS_BENEFITS = [
  {
    icon: PartyPopper,
    title: "Start a party",
    body: "Group up, then launch the same game together in one click.",
  },
  {
    icon: Globe2,
    title: "Host online servers",
    body: "Spin up a server for your party — no port forwarding, no setup.",
  },
  {
    icon: Users,
    title: "See who's playing",
    body: "Add friends, watch what they're in, and jump straight into it.",
  },
];

function PrivacyToggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg px-2 py-2 hover:bg-secondary/40 transition-colors">
      <div className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground leading-snug">{description}</span>
      </div>
      <div className="pt-0.5">
        <Checkbox
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
      </div>
    </div>
  );
}

function RequestList() {
  const { incomingRequests, outgoingRequests, respond } = useFriendsStore();
  const host = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify([incomingRequests, outgoingRequests]);
  useEffect(() => {
    const [incoming, outgoing] = JSON.parse(signature);
    requestCards(host.current!, incoming, outgoing, {
      respond, profile: name => window.open("/users/" + encodeURIComponent(name), "_blank", "noopener")
    });
  }, [signature, respond]);
  return <div ref={host} className="fd-requests" />;
}

function AddDialog({ children, close }: {children: ReactNode; close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
  }, []);
  return <dialog ref={ref} className="fd-modal" aria-label="Add friends" onClose={close}>
    <button type="button" className="fd-close" aria-label="Close" onClick={close}>×</button>
    {children}
  </dialog>;
}

/**
 * Picking preferred games when you raise your hand.
 *
 * Type-to-filter over the catalog with the picks pinned above it, so choosing
 * several is a few keystrokes rather than a scroll through everything — and
 * choosing none is a valid, one-click answer ("up for anything") rather than a
 * dead end.
 */
function LfgGamePicker({
  initialGames,
  games,
  busy,
  onCancel,
  onConfirm,
}: {
  initialGames: string[];
  games: PartyGameOption[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: (slugs: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>(initialGames);

  const titleOf = (slug: string) => games.find((g) => g.slug === slug)?.title || slug;

  const needle = query.trim().toLowerCase();
  const matches = games
    .filter((g) => !selected.includes(g.slug))
    .filter((g) => (needle ? g.title.toLowerCase().includes(needle) : true))
    .slice(0, needle ? 24 : 12);

  function toggle(slug: string) {
    setSelected((prev) =>
      prev.includes(slug)
        ? prev.filter((s) => s !== slug)
        : [...prev, slug]
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h4 className="font-bold">What do you want to play?</h4>
        <p className="text-sm text-muted-foreground">
          Pick games or leave this blank if you’re up for anything. Your PlayBound username and game picks appear in #find-players on the PlayBound Discord for up to an hour. You can hide your name in Friends → Privacy.
        </p>
      </div>

      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => toggle(slug)}
              className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground hover:brightness-110"
              title="Remove"
            >
              {titleOf(slug)}
              <X className="size-3" />
            </button>
          ))}
        </div>
      ) : null}

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search games…"
        className="h-10 w-full rounded-lg border border-border bg-secondary/50 px-3 text-sm shadow-sm backdrop-blur"
        autoComplete="off"
      />

      <div className="flex flex-wrap gap-1.5">
        {matches.length === 0 ? (
          <p className="text-xs text-muted-foreground">No games match that.</p>
        ) : (
          matches.map((game) => (
            <button
              key={game.slug}
              type="button"
              onClick={() => toggle(game.slug)}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-40"
            >
              {game.title}
            </button>
          ))
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => onConfirm(selected)}
          className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50"
        >
          {busy
            ? "Saving…"
            : selected.length > 0
            ? `Look for a party (${selected.length})`
            : "Look for a party"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-border bg-secondary px-4 py-2 text-sm font-semibold hover:bg-secondary/80"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function FriendsView({
  games,
  genres,
}: {
  games: PartyGameOption[];
  genres: string[];
}) {
  const { status } = useSession();
  const [addOpen, setAddOpen] = useState(false);
  const [appearOffline, setAppearOffline] = useState(false);
  const [hideActivity, setHideActivity] = useState(false);
  const [allowPlayInvites, setAllowPlayInvites] = useState(true);
  const [notifyFriendActivity, setNotifyFriendActivity] = useState(true);
  const [findable, setFindable] = useState(false);
  const [nameOnDiscord, setNameOnDiscord] = useState(true);
  const section = useWorkspaceSection("friends");
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [showGames, setShowGames] = useState(false);
  const [invite, setInvite] = useState<PlayInvite | null>(null);
  useEffect(() => {
    if (status !== "authenticated" || section !== "roster" || !document.querySelector(".pb-inbox button")) return;
    return watchInvites(async () => (await fetch("/api/play-invites")).json(), setInvite);
  }, [status, section]);
  const [windows, setWindows] = useState<WindowRow[]>([]);
  const availability = useRef<{quick:()=>void; plan:(id:string)=>void}>(null);
  const [invitees, setInvitees] = useState<string[]>([]);
  const [edition, setEdition] = useState<string>();
  const [appearBusy, setAppearBusy] = useState(false);
  const [lfgBusy, setLfgBusy] = useState(false);
  const [lfgActive, setLfgActive] = useState(false);
  const [lfgGames, setLfgGames] = useState<string[]>([]);
  const [searchGames, setSearchGames] = useState<string[]>([]);
  const [lfgPickerOpen, setLfgPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createGameSlug, setCreateGameSlug] = useState<string | undefined>();
  const {
    friends,
    refreshError,
    fetchFriends,
    incomingRequests,
    startPolling,
    stopPolling,
    removeFriend, blockUser,
  } = useFriendsStore();
  
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const partyParam = searchParams.get("party");
  const viaParam = searchParams.get("via") === "discord" ? "discord" : undefined;
  const gameParam = searchParams.get("game");
  const editionParam = searchParams.get("edition");
  const joiningPartyRef = useRef<string | null>(null);
  const focusedPartyRef = useRef<string | null>(null);
  
  const { 
    activeParty, 
    discoverableParties,
    error: partyError,
    startPolling: startPartyPolling, 
    stopPolling: stopPartyPolling,
    joinParty,
  } = usePartyStore();

  useEffect(() => {
    if (!activeParty || (partyParam || joiningPartyRef.current) !== activeParty.id || focusedPartyRef.current === activeParty.id) return;
    if (section!=="roster") return;
    const panel = document.getElementById("active-party");
    if (!panel || status !== "authenticated") return;
    focusedPartyRef.current = activeParty.id;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "start" });
  }, [activeParty, partyParam, status, section]);

  useEffect(() => {
    if (status === "authenticated") {
      startPolling(30000);
      telemetry.track("friends_page_viewed", {});
      void fetch("/api/presence/visibility")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          setAppearOffline(Boolean(data.appearOffline));
          setHideActivity(Boolean(data.hideActivityFromFriends));
          setAllowPlayInvites(data.allowPlayInvites !== false);
          setNotifyFriendActivity(data.notifyFriendActivity !== false);
          setFindable(Boolean(data.findableByGames));
          setNameOnDiscord(data.showNameOnDiscord !== false);
        })
        .catch(() => {});
      void fetch("/api/play-together")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.myLfg) {
            setLfgActive(Boolean(data.myLfg.active));
            if (Array.isArray(data.myLfg.gameSlugs)) setLfgGames(data.myLfg.gameSlugs);
            else if (data.myLfg.gameSlug) setLfgGames([data.myLfg.gameSlug]);
          }
        })
        .catch(() => {});
        
      if (partyParam && joiningPartyRef.current !== partyParam) {
        joiningPartyRef.current = partyParam;
        const alreadyJoined = usePartyStore.getState().activeParty?.id === partyParam;
        void (alreadyJoined ? Promise.resolve() : joinParty(partyParam, undefined, viaParam)).finally(() => {
          const next = new URLSearchParams(window.location.search);
          next.delete("party");
          next.delete("via");
          next.delete("section");
          const q = next.toString();
          router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
        });
      } else {
        void refreshPartyAndFriends();
      }
      if (gameParam) {
        if (!usePartyStore.getState().activeParty && games.some((game) => game.slug === gameParam)) {
          queueMicrotask(() => {
            setEdition(editionParam || undefined);
            setCreateGameSlug(gameParam);
            setCreateOpen(true);
          });
        }
        const next = new URLSearchParams(window.location.search);
        next.delete("game"); next.delete("edition");
        router.replace(pathname + (next.size ? "?" + next : ""), { scroll: false });
      }
      startPartyPolling(5000);
    }
    return () => {
      stopPolling();
      stopPartyPolling();
    };
  }, [status, startPolling, stopPolling, startPartyPolling, stopPartyPolling, partyParam, viaParam, gameParam, editionParam, games, joinParty, pathname, router]);

  async function patchVisibility(patch: Record<string, boolean>) {
    setAppearBusy(true);
    try {
      const res = await fetch("/api/presence/visibility", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return false;
      if (patch.appearOffline !== undefined) {
        setAppearOffline(patch.appearOffline);
        telemetry.track("appear_offline_toggled", { enabled: patch.appearOffline });
      }
      if (patch.hideActivityFromFriends !== undefined) {
        setHideActivity(patch.hideActivityFromFriends);
      }
      if (patch.allowPlayInvites !== undefined) {
        setAllowPlayInvites(patch.allowPlayInvites);
      }
      if (patch.notifyFriendActivity !== undefined) {
        setNotifyFriendActivity(patch.notifyFriendActivity);
      }
      if (patch.findableByGames !== undefined) {
        setFindable(patch.findableByGames);
      }
      if (patch.showNameOnDiscord !== undefined) {
        setNameOnDiscord(patch.showNameOnDiscord);
      }
      return true;
    } finally {
      setAppearBusy(false);
    }
  }

  async function toggleAppearOffline() {
    await patchVisibility({ appearOffline: !appearOffline });
  }

  /**
   * Turning it off is one click. Turning it on opens the picker first so the
   * preferred games can be chosen — sending "looking, for anything" and making
   * people edit it afterwards is the worse default.
   */
  async function toggleLfg() {
    if (!lfgActive) {
      setSearchGames([]);
      setLfgPickerOpen((v) => !v);
      return;
    }
    setLfgBusy(true);
    try {
      const res = await fetch("/api/presence/lfg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      if (res.ok) {
        setLfgActive(false);
        setLfgGames([]);
        telemetry.track("lfg_disabled", {});
      }
    } finally {
      setLfgBusy(false);
    }
  }

  async function startLfg(gameSlugs: string[]) {
    setLfgBusy(true);
    try {
      const res = await fetch("/api/presence/lfg", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: true, gameSlugs }),
      });
      if (res.ok) {
        setLfgActive(true);
        setLfgGames(gameSlugs);
        setLfgPickerOpen(false);
        telemetry.track("lfg_enabled", { gameCount: gameSlugs.length });
      }
    } finally {
      setLfgBusy(false);
    }
  }

  if (status === "loading") {
    return <div className="animate-pulse text-muted-foreground">Loading friends...</div>;
  }

  /*
   * Signed-out visitors get the pitch, not just a locked door.
   *
   * This used to be one line — "Sign in to view and manage your friends." —
   * which describes the wall rather than what is behind it. Parties, hosted
   * online servers and presence are the reason to make an account, and the
   * launcher install base had never been told they exist. The Create a party
   * button stays visible and routes into signup rather than disappearing.
   */
  if (status !== "authenticated") {
    return (
      <div className="new-friends-promo mt-5 rounded-xl border border-border bg-card px-5 py-8 text-center sm:px-8">
        <PartyPopper className="mx-auto size-8 text-primary" />
        <h2 className="mt-3 text-xl font-extrabold tracking-tight">Play together on PlayBound</h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
          A free account unlocks the social side of the launcher. Games stay free either way.
        </p>

        <ul className="mx-auto mt-5 grid max-w-lg gap-2.5 text-left sm:grid-cols-3">
          {ANON_FRIENDS_BENEFITS.map((benefit) => (
            <li
              key={benefit.title}
              className="rounded-lg border border-border bg-secondary/40 px-3 py-3"
            >
              <benefit.icon className="size-4 text-primary" />
              <p className="mt-1.5 text-sm font-bold">{benefit.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{benefit.body}</p>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={gameParam ? `/signup?from=party&next=${encodeURIComponent(`/friends?game=${gameParam}`)}` : "/signup?from=party"}
            onClick={() => telemetry.track("anon_create_party_clicked", { source: "friends" })}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
          >
            <PartyPopper className="size-4" />
            Create a party
          </Link>
          <Link
            href="/login?callbackUrl=/friends"
            className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-6 py-2.5 text-sm font-bold transition-colors hover:bg-secondary/70"
          >
            <LogIn className="size-4" />
            Sign in
          </Link>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Free forever. No card, no install required.</p>
      </div>
    );
  }

  const selected = friends.filter(f => picked.includes(f.id));
  const shared = compatibleGames(selected, games.filter(supportsLauncherParty));
  const free = friends.filter(f => f.presence.lookingForPlayers || windows.some(w => w.id === f.id && w.free));
  const lead = leadAction(friends, activeParty, discoverableParties, free,
    windows.find(w => w.match && friends.some(f => f.id === w.id)), incomingRequests.length,
    invite && {...invite, title:games.find(g=>g.slug===invite.gameSlug)?.title});

  function navigate(tab: string) {
    const url = new URL(location.href);
    url.searchParams.set("section",tab);
    window.history.pushState(null, "", url);
  }
  function review(ids: string[], slug?: string, editionSlug?: string) {
    if (activeParty) { document.getElementById("active-party")?.scrollIntoView(); return; }
    if (section!=="roster") navigate("roster");
    setInvitees(ids); setCreateGameSlug(slug); setEdition(editionSlug);
    setCreateOpen(true);
    requestAnimationFrame(() => document.getElementById("friend-create")?.scrollIntoView({block:"start"}));
  }
  function takeLead() {
    switch (lead.type) {
      case "party": document.getElementById("active-party")?.scrollIntoView(); break;
      case "invite": document.querySelector<HTMLButtonElement>(".pb-inbox button")?.click(); break;
      case "join": if (lead.id) void joinParty(lead.id); break;
      case "choose": setPicked(free.slice(0,7).map(f=>f.id)); setShowGames(true); break;
      case "time": if (lead.id) availability.current?.plan(lead.id); navigate("schedule"); break;
      case "requests": navigate("requests"); break;
      case "add": setAddOpen(true); break;
    }
  }
  function group(f: FriendUser) {
    return free.includes(f) ? "Free now" : f.presence.status === "offline" ? "Offline" : "Online";
  }
  function row(f: FriendUser) {
    const p = f.presence;
    const room = discoverableParties.find(r => r.id === p.currentPartyId);
    const joinable = room && !activeParty && room.memberCount < room.maxSize && !room.hasPassword && ["friends","public"].includes(room.visibility);
    const game = p.status === "playing" && p.currentGameId;
    const link = game && f.join?.href && ["supported","requiresManualJoin"].includes(f.join.capability) ? f.join : null;
    const time = windows.find(w => w.id===f.id);
    const status = p.currentPartyId ? (activeParty?.id===p.currentPartyId ? "In your party" : "In a party") :
      p.lookingForPlayers ? "Looking for players" : time?.free ? "Free now" : game ? "Playing" : p.status==="away" ? "Away" : group(f);
    const search = p.lookingForPlayersGameIds?.length ? p.lookingForPlayersGameIds :
      p.lookingForPlayersGameId ? [p.lookingForPlayersGameId] : [];
    const context = p.currentGameTitle || p.lookingForPlayersGameTitle || (time?.free ? time.label : f.sharedGames?.length ? f.sharedGames.length+" shared game"+(f.sharedGames.length===1?"":"s") : "");
    return <div className="fd-person-row" key={f.id}>
      <input type="checkbox" aria-label={"Select "+f.username} checked={picked.includes(f.id)}
        onChange={e=>setPicked(e.target.checked?[...picked,f.id]:picked.filter(id=>id!==f.id))}/>
      <span className="fd-face">{f.username[0]}
        {/* Remote account images use a local initial when a provider fails. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {f.image && /^(https:|\/)/.test(f.image) && <img alt={`Profile picture of ${f.username}`} src={f.image} referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true}/>}
      </span>
      <div className="fd-name">
        <Link href={"/users/"+encodeURIComponent(f.username)}>{f.username}<MultiPassBadge name={f.username}/></Link>
        <small>{[status,context].filter(Boolean).join(" · ")}</small>
      </div>
      {joinable ? <button className="fd-primary" onClick={()=>void joinParty(room.id)}>Join party</button> :
        p.lookingForPlayers && search.length ? <button className="fd-button" onClick={()=>{
          setSearchGames(search);
          setLfgPickerOpen(true);
          requestAnimationFrame(()=>document.getElementById("friend-search-games")?.scrollIntoView({block:"center"}));
        }}>Join search</button> :
        game ? <Link className="fd-button" href={link?.href || "/games/"+encodeURIComponent(game)}>{link?.label || "View game"}</Link> :
        !activeParty && free.includes(f) ? <button className="fd-button" onClick={()=>review([f.id])}>Invite</button> : null}
      <details className="fd-more"><summary aria-label={"Options for "+f.username}>•••</summary>
        <div><Link href={"/users/"+encodeURIComponent(f.username)}>View profile</Link>
        {!activeParty && <button onClick={()=>review([f.id])}>Invite to party</button>}
        {f.discordLinked && <a href="https://discord.com/app" target="_blank" rel="noreferrer">Discord</a>}
        <button onClick={()=>{if(confirm("Remove "+f.username+"?")) void removeFriend(f.id);}}>Remove friend</button>
        <button onClick={()=>{if(confirm("Block "+f.username+"?")) void blockUser(f.id);}}>Block</button></div>
      </details>
    </div>;
  }
  const matches = friends.filter(f=>f.username.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="fd-page">
      <FriendInviteClaim />
      <header className="fd-line">
        <h1 className="text-3xl font-extrabold tracking-tight">Friends</h1>
        <div className="fd-actions">
          <div className="fd-secondary" data-open={more}>
            <PopoutButton />
          {!activeParty && <button className="fd-button" onClick={()=>createOpen ? setCreateOpen(false) : review([])}>{createOpen ? "Close" : "Start party"}</button>}
          <button className="fd-button" disabled={lfgBusy} onClick={()=>void toggleLfg()}>{lfgActive ? "Stop looking" : lfgPickerOpen ? "Close" : "Look for party"}</button>
          </div>
          <button className="fd-button" onClick={()=>{if(section!=="schedule") navigate("schedule"); availability.current?.quick();}}>I’m free now</button>
          <button className="fd-primary" onClick={()=>setAddOpen(true)}>+ Add friends</button>
          <button className="fd-button fd-menu" aria-label="More friend actions" aria-expanded={more} onClick={()=>setMore(!more)}>•••</button>
        </div>
      </header>
      {addOpen && <AddDialog close={()=>setAddOpen(false)}><AddFriends games={games} genres={genres} findable={findable}
        onFindable={() => patchVisibility({ findableByGames: true })}/></AddDialog>}
      {createOpen && !activeParty && <div id="friend-create">
        <div className="fd-line"><strong>{games.find(g=>g.slug===createGameSlug)?.title || "Review party"} {edition}</strong><button className="fd-button" onClick={()=>setCreateOpen(false)}>Cancel</button></div>
        <CreatePartyPanel key={[createGameSlug,edition,...invitees].join(":")} initialFriends={invitees} playerLimit={Math.min(8,games.find(g=>g.slug===createGameSlug)?.maxPlayers || 8)} gameSlug={createGameSlug} editionSlug={edition}
          onCreated={()=>{setCreateOpen(false);setPicked([]);}} />
      </div>}
      {lfgPickerOpen ? (
        <div id="friend-search-games"><LfgGamePicker key={searchGames.join(",")} initialGames={searchGames}
          games={games}
          busy={lfgBusy}
          onCancel={() => setLfgPickerOpen(false)}
          onConfirm={(slugs) => void startLfg(slugs)}
        /></div>
      ) : null}
      {lfgActive ? (
        <p className="text-sm text-muted-foreground">
          You&apos;re looking to party
          {lfgGames.length > 0
            ? ` · ${lfgGames
                .map((slug) => games.find((g) => g.slug === slug)?.title || slug)
                .join(", ")}`
            : " · up for anything"}
          {" — "}
          <Link href="/looking-to-party" className="font-semibold text-primary hover:underline">
            see who else is
          </Link>
        </p>
      ) : null}

      <WorkspaceSections area="friends" active={section} requests={incomingRequests.length}/>
      <div hidden={section!=="schedule"}>
        <PlayAvailabilityPanel key={friends.map(f=>f.id).sort().join(",")} games={games} onWindows={setWindows} ref={availability} />
      </div>
      {section==="requests" && <RequestList />}
      <div hidden={section!=="privacy"} className="rounded-xl border border-border bg-card p-4">
          <div className="space-y-2">
            <PrivacyToggle
              label="Appear offline"
              description="Friends see you as offline"
              checked={appearOffline}
              disabled={appearBusy}
              onChange={() => void toggleAppearOffline()}
            />
            <PrivacyToggle
              label="Hide what I'm playing"
              description="Stay online without sharing game activity"
              checked={hideActivity}
              disabled={appearBusy}
              onChange={() => void patchVisibility({ hideActivityFromFriends: !hideActivity })}
            />
            <PrivacyToggle
              label="Allow play invites"
              description="Friends can invite you to play"
              checked={allowPlayInvites}
              disabled={appearBusy}
              onChange={() => void patchVisibility({ allowPlayInvites: !allowPlayInvites })}
            />
            <PrivacyToggle
              label="Play activity notifications"
              description="Friends’ activity and Play Together matches"
              checked={notifyFriendActivity}
              disabled={appearBusy}
              onChange={() =>
                void patchVisibility({ notifyFriendActivity: !notifyFriendActivity })
              }
            />
            <PrivacyToggle
              label="Let players find me by game"
              description={
                findable && (appearOffline || hideActivity)
                  ? "Paused while you appear offline or hide what you're playing"
                  : "Signed-in players can find you by the games in your library"
              }
              checked={findable}
              disabled={appearBusy}
              onChange={() => void patchVisibility({ findableByGames: !findable })}
            />
            <PrivacyToggle
              label="Show my name in Discord"
              description="Your PlayBound username appears in #find-players when you're looking to play"
              checked={nameOnDiscord}
              disabled={appearBusy}
              onChange={() => void patchVisibility({ showNameOnDiscord: !nameOnDiscord })}
            />
          </div>
      </div>

      {partyError && !activeParty ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm font-semibold text-destructive flex items-center justify-between gap-2">
          <span>{partyError}</span>
          {partyError.toLowerCase().includes("friends-only") ? (
            <span>Ask the host to add you as a friend or switch the party to Public.</span>
          ) : null}
          <button
            type="button"
            onClick={() => usePartyStore.setState({ error: null })}
            className="text-xs opacity-75 hover:opacity-100 underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {section==="roster" && refreshError && <div role="alert" className="fd-line">Couldn’t refresh your friends. <button className="fd-button" onClick={()=>void fetchFriends()}>Retry</button></div>}
      {section==="roster" && !!incomingRequests.length && <div className="phone-only"><RequestList /></div>}
      {section==="roster" && <section className={"fd-lead"+(activeParty||invite||lead.type==="add"?"":" phone-hide")}><div><small>PLAY TOGETHER</small><h2>{lead.title}</h2><p>{lead.info}</p></div><button className="fd-primary" onClick={takeLead}>{lead.action}</button></section>}
      {activeParty && (
        <div hidden={section!=="roster"} id="active-party" tabIndex={-1} aria-label="Your party" className="new-friends-active-party space-y-3">
          <PartyView party={activeParty} games={games} />
        </div>
      )}
      
      {section==="roster" && <div className="fd-columns">
        <div>
          <input className="fd-input" type="search" aria-label="Search friends" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search friends"/>
          {!!selected.length && <div className="fd-selection">
            <div className="fd-actions"><strong>{selected.length} selected</strong>
              <button className="fd-button" onClick={()=>setShowGames(!showGames)}>Shared games</button>
              {!activeParty && <button className="fd-primary" onClick={()=>review(selected.map(f=>f.id))}>Invite to party</button>}
              <button className="fd-button" onClick={()=>{setPicked([]);setShowGames(false);}}>Clear</button></div>
            {showGames && <div className="fd-actions">
              {!shared.length && <small>No matching multiplayer installs for this group. Check editions and player limits.</small>}
              {shared.map(g=><button key={g.slug} className="fd-button" onClick={()=>activeParty ? router.push("/games/"+encodeURIComponent(g.slug)) : review(selected.map(f=>f.id),g.slug,g.editionSlug)}>{g.title} {g.editionSlug}</button>)}
            </div>}
          </div>}
          {!matches.length && <p className="fd-muted">{friends.length ? "No friends match that name." : "Your friends will appear here."}</p>}
          {["Free now","Online","Offline"].map(label=>{
            const people = matches.filter(f=>group(f)===label);
            return people.length ? <section key={label} className="fd-group"><h3>{label} · {people.length}</h3>{people.map(row)}</section> : null;
          })}
        </div>
        <aside className="space-y-4">
          <div className="fd-card"><h3>Up next</h3>
            {windows.slice(0,3).map(w=><button className="fd-window" key={w.id} onClick={()=>{availability.current?.plan(w.id);navigate("schedule");}}>{w.username}<small>{w.label}{w.match ? " · Both free" : ""}</small></button>)}
            {!windows.length && <p className="fd-muted">No shared times yet.</p>}
            <button className="fd-button" onClick={()=>navigate("schedule")}>Find a time →</button>
          </div>
          <FriendsUpcomingEvents />
          {!activeParty && <div className="phone-hide"><PartyDiscovery /></div>}
        </aside>
      </div>}
      {section==="schedule" && <FriendsUpcomingEvents />}
    </div>
  );
}

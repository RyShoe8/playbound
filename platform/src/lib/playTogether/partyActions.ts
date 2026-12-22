/**
 * The party card's action bar, decided server-side.
 *
 * The launcher panel and the web panel are two hand-written renderings of the
 * same screen, and they had drifted: the launcher had grown couch mode, a
 * virtual-LAN exception to "waiting for host", an armed join you can call off,
 * and a "Server Starting…" state, none of which the web had. Even the copy had
 * split — one said "Start Game and your party gets a controller link", the
 * other "Start the game and…".
 *
 * This is the same treatment `partyReadiness` already gives "can this party
 * play yet", for the same reason: the launcher is plain JS in a separate
 * package and cannot import this file, so any rule left client-side gets
 * hand-ported and drifts. The clients render this; they do not recompute it.
 *
 * Icons and tones are named, not styled. An Electron renderer with inline SVG
 * and a React app with lucide components cannot share a widget, but they can
 * share the decision about which icon and which colour role belongs on a
 * button — which is the part that was actually diverging.
 */

import type { InstallProgress } from "@/lib/gameHost/client";
import { describeInstall } from "@/lib/gameHost/installText";

/** Colour role. Each client maps these onto its own palette. */
export type PartyActionTone = "primary" | "secondary" | "success" | "danger" | "muted";

/** Icon slot. Each client maps these onto its own icon set. */
export type PartyActionIcon =
  | "play"
  | "loader"
  | "check"
  | "x"
  | "phone"
  | "logout"
  | "crown"
  | "users"
  | "download";

export interface PartyActionButton {
  visible: boolean;
  label: string;
  enabled: boolean;
  /** Why it is disabled, or what it will do. Empty when there is nothing to add. */
  title: string;
  icon: PartyActionIcon | null;
  tone: PartyActionTone;
}

export interface PartyActionNote {
  tone: "info" | "error";
  text: string;
  /** Present when `text` describes a server being installed, for clients that can draw a bar. */
  install?: InstallProgress;
}

export interface PartyCouchPanel {
  /** The badge under the game: this title has no online play. */
  badge: string;
  /** Whose machine runs it, phrased for the viewer. */
  where: string;
  status: "none" | "pending" | "ready" | "failed";
  joinCode: string | null;
  joinUrl: string | null;
  /** What happens next, or what went wrong. */
  note: string;
}

export interface PartyServerControlNote {
  phase: "live" | "pre-launch";
  /** The shared sentence. Each client appends its own way in. */
  lead: string;
  /** Launcher tail, with {key} still to be replaced by the overlay chord. */
  launcherTail: string;
  /** Web tail — the controls are on the page, so no shortcut is named. */
  webTail: string;
}

export interface PartyActions {
  ready: PartyActionButton;
  join: PartyActionButton;
  /*
   * The join button as it reads once the viewer has armed a join and is waiting
   * for the server. Whether that is happening is client-side state the server
   * cannot see, so the client swaps to this rather than writing its own labels
   * — which is how the strings would get forked again.
   */
  joinArmed: PartyActionButton;
  couch: PartyCouchPanel | null;
  /** Inline notes under the action bar, in display order. */
  notes: PartyActionNote[];
  /** Show the "Playing" pill instead of a join button. */
  playingPill: boolean;
  /** Member-row status words, so the two lists cannot disagree. */
  memberReadyLabel: string;
  memberNotReadyLabel: string;
  /** Told to the host when this party's server can actually be administered. */
  serverControl: PartyServerControlNote | null;
}

export interface PartyActionsInput {
  viewerId: string;
  leaderId: string;
  leaderUsername?: string | null;
  status?: string | null;
  gameSlug?: string | null;
  hostMode?: string | null;
  selfHostReady?: boolean;
  members: Array<{ userId: string; ready?: boolean }>;
  hosted?: { enabled?: boolean; status?: string | null; error?: string | null; install?: InstallProgress } | null;
  lan?: {
    enabled?: boolean;
    status?: string | null;
    error?: string | null;
    configured?: boolean;
  } | null;
  couch?: {
    enabled?: boolean;
    status?: string | null;
    joinCode?: string | null;
    joinUrl?: string | null;
    error?: string | null;
  } | null;
  /** Resolved elsewhere; see PartyPayload.serverControl. */
  serverControl?: { supported?: boolean; phase?: "live" | "pre-launch" | null } | null;
}

/** Every string the party action bar can show. One place, so both clients agree. */
export const PARTY_COPY = {
  readyUp: "Ready Up",
  cancelReady: "Cancel Ready",
  pickGameFirst: "Pick a game first",
  startGame: "Start Game",
  joinGame: "Join Game",
  waitingForHost: "Waiting for host",
  serverStarting: "Server Starting…",
  joinArmed: "Joining when the server is ready…",
  joinArmedTitle: "PlayBound will join you as soon as the server is up — click to stop waiting",
  hostMustStart: "The host must use Start Game in this party before you can join",
  serverStillStarting: "The game server is still starting",
  serverPending: "Server is starting — click to join when ready",
  connectFailed: "Could not start the party connection",
  hostedFailed: "Could not start the PlayBound server.",
  hostedPending: "Starting PlayBound server…",
  hostedPickServer: "Now pick a server under Public server above.",
  lanPending: "Setting up the party network…",
  lanFailed:
    "Could not set up the party network. The discovery reflector may not be running on the NetBird VPS.",
  /*
   * LOCAL_COUCH_GAMES: Connect's online multiplayer is host PC + remote pads
   * (± host video). Never say "no online play" — that contradicts the product.
   */
  couchBadge: "Online multiplayer · Connect",
  couchLeaderNext: "Start Game to open online multiplayer — friends join with the link (keyboard & mouse by default).",
  couchMemberNext: "When the host starts, use Join online — keyboard & mouse by default; pads optional.",
  couchFailed: "Could not start online controllers on the host's PC.",
  joinOnline: "Join online",
  waitingForController: "Waiting for host…",
  waitingForControllerTitle: "The host is starting online multiplayer — your join link appears in a moment",
  openControllerTitle: "Join the host session — keyboard & mouse by default (pads optional)",
  waitingForPartyReady: "Everyone must ready up before starting",
  /*
   * A host with an administrable server has no way to discover that from the
   * party panel, and the moment they want it — mid-match, wrong map — is the
   * moment they will not go hunting. The lead sentence is shared; the clause
   * that says how to get in cannot be, because the launcher's controls live
   * behind an overlay chord and the web's sit on the page. Both halves are
   * owned here so neither can be reworded on one surface only.
   */
  serverControlPreLaunch: "Set the map, slots and the rest before the server starts",
  serverControlLive: "Change this server's settings without leaving the game",
  serverControlLauncherTail: "press {key} now, or in game once you are playing.",
  serverControlLauncherLiveTail: "press {key} in game to open the PlayBound overlay.",
  serverControlWebTail: "use the controls below.",
  // Once the game is running the player is in it, not on this page.
  serverControlWebLiveTail:
    "press Ctrl+P (⌘+P on Mac) in game to open the PlayBound helper: game controls, server settings and more.",
  memberReady: "Ready",
  memberNotReady: "Not ready",
  playing: "Playing",
} as const;

const button = (over: Partial<PartyActionButton>): PartyActionButton => ({
  visible: true,
  label: "",
  enabled: true,
  title: "",
  icon: null,
  tone: "primary",
  ...over,
});

export function computePartyActions(input: PartyActionsInput): PartyActions {
  const isLeader = String(input.leaderId) === String(input.viewerId);
  const me = input.members.find((m) => String(m.userId) === String(input.viewerId));
  const isReady = Boolean(me?.ready);
  const hasGame = Boolean(input.gameSlug);
  const ended = input.status === "ended";
  const inFlight = input.status === "launching" || input.status === "playing";

  const hosted = input.hosted ?? {};
  const lan = input.lan ?? {};
  const couch = input.couch ?? {};
  const couchOn = Boolean(couch.enabled);

  const isPeerOrLan = !hosted.enabled || Boolean(lan.enabled);
  /*
   * A virtual-LAN party has no listen server to probe, so selfHostReady is a
   * flag nothing ever sets — HoloCure sat on "Waiting for host" forever. Once
   * the party is in flight everyone is on the segment and the game does its
   * own finding.
   */
  const waitingForLeader =
    !isLeader &&
    !couchOn &&
    isPeerOrLan &&
    (input.hostMode !== "self" || lan.enabled ? !inFlight : !input.selfHostReady);

  const memberWaitingForConnect =
    !isLeader &&
    !couchOn &&
    ((input.hostMode === "self" && !lan.enabled && !input.selfHostReady) ||
      (Boolean(hosted.enabled) && hosted.status !== "ready") ||
      (Boolean(lan.enabled) && lan.configured !== false && lan.status !== "ready"));

  const joinConnectFailed =
    !inFlight &&
    ((Boolean(hosted.enabled) && hosted.status === "failed") ||
      (Boolean(lan.enabled) && lan.status === "failed"));

  /*
   * Couch / online local-co-op: leader starts the host session; members Join
   * online by opening the controller link (pads ± stream), never a second game copy.
   */
  const couchReady =
    couchOn &&
    String(couch.status || "") === "ready" &&
    Boolean(couch.joinCode || couch.joinUrl);
  const couchMemberWaiting =
    couchOn && !isLeader && (isReady || inFlight) && !couchReady && !ended;
  const allReadyUp =
    input.members.length > 0 && input.members.every((m) => Boolean(m.ready));
  const waitingForPartyReady = !inFlight && !allReadyUp && hasGame;
  const canJoin =
    hasGame &&
    !ended &&
    (isReady || inFlight) &&
    (!couchOn || isLeader || couchReady || couchMemberWaiting);
  const waitingForServer = !isLeader && memberWaitingForConnect && !waitingForLeader;

  const label =
    couchOn && !isLeader
      ? couchReady
        ? PARTY_COPY.joinOnline
        : PARTY_COPY.waitingForController
      : isLeader && !inFlight
        ? PARTY_COPY.startGame
        : waitingForLeader
          ? PARTY_COPY.waitingForHost
          : waitingForServer
            ? PARTY_COPY.serverStarting
            : PARTY_COPY.joinGame;

  /*
   * Failure is checked before "still starting", which is the opposite of the
   * order the launcher had. A failed room also satisfies memberWaitingForConnect
   * (its status is not "ready"), so the launcher told the player the server was
   * still starting when it had already given up — burying the one line that
   * said what went wrong. Both clients render this, so the order is fixed once.
   */
  const connectError =
    hosted.status === "failed" || lan.status === "failed"
      ? hosted.error || lan.error || PARTY_COPY.connectFailed
      : "";
  const title =
    waitingForPartyReady && (isLeader || isReady)
      ? PARTY_COPY.waitingForPartyReady
      : couchOn && !isLeader
      ? couchReady
        ? PARTY_COPY.openControllerTitle
        : PARTY_COPY.waitingForControllerTitle
      : waitingForLeader
        ? PARTY_COPY.hostMustStart
        : connectError
          ? connectError
          : waitingForServer
            ? PARTY_COPY.serverStillStarting
            : hosted.status === "pending" || lan.status === "pending"
              ? PARTY_COPY.serverPending
              : "";

  const notes: PartyActionNote[] = [];
  if (input.hostMode === "public" && hosted.enabled && hosted.status !== "ready") {
    notes.push({ tone: "info", text: PARTY_COPY.hostedPickServer });
  } else if (hosted.enabled && hosted.status === "pending") {
    // In words here, so launchers that have no progress bar still say it.
    const install = hosted.install ? describeInstall(hosted.install) : null;
    notes.push({
      tone: "info",
      text: install
        ? `${install.title}${install.percent !== null ? ` (${install.percent}%)` : ""}. ${install.ready}.`
        : PARTY_COPY.hostedPending,
      ...(hosted.install ? { install: hosted.install } : {}),
    });
  } else if (hosted.enabled && hosted.status === "failed") {
    notes.push({ tone: "error", text: hosted.error || PARTY_COPY.hostedFailed });
  }
  if (lan.enabled && lan.status === "pending") {
    notes.push({ tone: "info", text: PARTY_COPY.lanPending });
  } else if (lan.enabled && lan.status === "failed") {
    notes.push({ tone: "error", text: lan.error || PARTY_COPY.lanFailed });
  }

  const joinEnabled = couchOn && !isLeader
    ? couchReady
    : !(
        joinConnectFailed ||
        waitingForLeader ||
        memberWaitingForConnect ||
        waitingForPartyReady
      );

  return {
    ready: button({
      visible: !ended && !inFlight,
      label: isReady ? PARTY_COPY.cancelReady : PARTY_COPY.readyUp,
      enabled: hasGame,
      title: hasGame ? "" : PARTY_COPY.pickGameFirst,
      icon: isReady ? "x" : "check",
      tone: isReady ? "secondary" : "success",
    }),
    join: button({
      visible: canJoin,
      label,
      enabled: joinEnabled,
      title,
      icon:
        couchOn && !isLeader
          ? couchReady
            ? "phone"
            : "loader"
          : waitingForLeader || waitingForServer
            ? "loader"
            : "play",
      tone: "primary",
    }),
    joinArmed: button({
      visible: canJoin && !(couchOn && !isLeader),
      label: PARTY_COPY.joinArmed,
      /*
       * Stays clickable: the only thing left to ask of it is "stop waiting",
       * and everything that would otherwise disable it is already said by the
       * label.
       */
      enabled: true,
      title: PARTY_COPY.joinArmedTitle,
      icon: "loader",
      tone: "primary",
    }),
    couch: couchOn
      ? {
          badge: PARTY_COPY.couchBadge,
          where: isLeader
            ? "Online multiplayer on your PC — friends join with the link (keyboard & mouse by default)."
            : `Online multiplayer on ${input.leaderUsername || "the host"}'s PC — join with the link (keyboard & mouse by default).`,
          status: (couch.status as PartyCouchPanel["status"]) || "none",
          joinCode: couch.joinCode || null,
          joinUrl:
            couch.joinUrl ||
            (couch.joinCode ? `https://playbound.club/c/${couch.joinCode}` : null),
          note:
            couch.status === "failed"
              ? couch.error || PARTY_COPY.couchFailed
              : isLeader
                ? PARTY_COPY.couchLeaderNext
                : PARTY_COPY.couchMemberNext,
        }
      : null,
    notes,
    playingPill: input.status === "playing" && !canJoin,
    memberReadyLabel: PARTY_COPY.memberReady,
    memberNotReadyLabel: PARTY_COPY.memberNotReady,
    serverControl:
      input.serverControl?.supported && !ended
        ? {
            phase: input.serverControl.phase === "pre-launch" ? "pre-launch" : "live",
            lead:
              input.serverControl.phase === "pre-launch"
                ? PARTY_COPY.serverControlPreLaunch
                : PARTY_COPY.serverControlLive,
            launcherTail:
              input.serverControl.phase === "pre-launch"
                ? PARTY_COPY.serverControlLauncherTail
                : PARTY_COPY.serverControlLauncherLiveTail,
            webTail:
              input.serverControl.phase === "pre-launch"
                ? PARTY_COPY.serverControlWebTail
                : PARTY_COPY.serverControlWebLiveTail,
          }
        : null,
  };
}

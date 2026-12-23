import { computePartyActions } from "@/lib/playTogether/partyActions";
import type { PassGame, PassSeats } from "./passPlan";

/**
 * A practice party that runs in the browser. Nothing is saved or sent. Button
 * labels and rules come from computePartyActions, the same as a real party.
 */
export const YOU = "You";
const FRIENDS = [
  ["Sidewinder", "fox"], ["Gizmo", "robot"], ["Northline", "yeti"], ["Marigold", "bunny"], ["Tango", "shark"],
  ["Pixelpaw", "cat"], ["Rook", "knight"], ["Juniper", "ranger"], ["Bolt", "racer"], ["Waffles", "toaster"],
  ["Nimbus", "ufo"], ["Cinder", "dragon"], ["Moss", "frog"], ["Harbor", "pirate"], ["Echo", "ghost"],
  ["Quill", "owl"], ["Dynamo", "mech"], ["Pebble", "penguin"], ["Vesper", "wizard"],
  ["Nova", "alien"], ["Sunny", "duck"], ["Lyric", "bard"], ["Echoes", "bat"],
].map(([name, picture]) => ({ name, image: `/avatars/${picture}.svg` }));
export const DEMO_FRIENDS = FRIENDS.length;

export type DemoMember = { name: string; image: string; ready: boolean };
export type DemoParty = {
  free: number;
  seats: PassSeats;
  /** Whether the pass is switched on, so people can see the difference. */
  pass: boolean;
  community: boolean;
  status: "forming" | "launching" | "playing";
  game: PassGame | null;
  members: DemoMember[];
  /** Invited, still on the way. */
  invited: string[];
  chat: { id: number; from: string; text: string }[];
  /** Things tried so far. */
  tried: { grow: boolean; game: boolean; start: boolean; chat: boolean };
};
export type DemoAction =
  | { type: "invite"; count: number }
  | { type: "arrive" }
  | { type: "remove"; name: string }
  | { type: "pick"; game: PassGame }
  | { type: "ready" }
  | { type: "friendReady" }
  | { type: "start" }
  | { type: "live" }
  | { type: "again" }
  | { type: "say"; text: string }
  | { type: "reply" }
  | { type: "community"; on: boolean }
  | { type: "pass"; on: boolean };

const say = (state: DemoParty, from: string, text: string) => [...state.chat, { id: (state.chat.at(-1)?.id ?? 0) + 1, from, text }];
const REPLIES = ["Ready when you are!", "This is going to be good.", "One sec, grabbing a drink.", "Same teams as last time?", "Let’s go!"];

export function startDemo(free: number, seats: PassSeats): DemoParty {
  const friends = FRIENDS.slice(0, Math.max(0, Math.min(3, free - 1)));
  const state: DemoParty = {
    free, seats, pass: seats > 0, community: true, status: "forming", game: null, invited: [], chat: [],
    members: [{ name: YOU, image: "/avatars/gamer.svg", ready: false }, ...friends.map((f) => ({ ...f, ready: false }))],
    tried: { grow: false, game: false, start: false, chat: false },
  };
  return { ...state, chat: say(state, friends[0]?.name ?? YOU, "I’m in. Who else is coming?") };
}

/** How many people the party can hold right now. */
export function demoLimit({ free, seats, pass, community, game }: DemoParty) {
  return Math.min((community ? free : 0) + (pass ? seats : 0), game?.holds ?? Infinity);
}
export const demoSpots = (state: DemoParty) =>
  Math.max(0, Math.min(demoLimit(state) - state.members.length - state.invited.length, FRIENDS.length + 1 - state.members.length - state.invited.length));

export function demoActions(state: DemoParty) {
  return computePartyActions({
    viewerId: YOU, leaderId: YOU, leaderUsername: YOU, status: state.status, gameSlug: state.game?.slug, hostMode: "dedicated",
    members: state.members.map((m) => ({ userId: m.name, ready: m.ready })),
    hosted: { enabled: state.status !== "forming", status: state.status === "playing" ? "ready" : "pending" },
  });
}

export function demoReducer(state: DemoParty, action: DemoAction): DemoParty {
  switch (action.type) {
    case "invite": {
      const here = new Set([...state.members.map((m) => m.name), ...state.invited]);
      const next = FRIENDS.filter((f) => !here.has(f.name)).slice(0, Math.min(action.count, demoSpots(state)));
      return next.length ? { ...state, invited: [...state.invited, ...next.map((f) => f.name)] } : state;
    }
    case "arrive": {
      const [name, ...invited] = state.invited;
      const friend = FRIENDS.find((f) => f.name === name);
      if (!friend) return state;
      const members = [...state.members, { ...friend, ready: false }];
      return { ...state, invited, members, tried: { ...state.tried, grow: state.tried.grow || members.length > state.free } };
    }
    case "remove":
      return action.name === YOU ? state : { ...state, members: state.members.filter((m) => m.name !== action.name) };
    case "pick":
      // The picker never offers a game that can't hold everyone. A new game starts over.
      if (action.game.holds < state.members.length + state.invited.length) return state;
      return { ...state, game: action.game, status: "forming", members: state.members.map((m) => ({ ...m, ready: false })), tried: { ...state.tried, game: true } };
    case "ready":
      if (!state.game || state.status !== "forming") return state;
      return { ...state, members: state.members.map((m) => (m.name === YOU ? { ...m, ready: !m.ready } : m)) };
    case "friendReady": {
      const at = state.members.findIndex((m) => m.name !== YOU && !m.ready);
      return state.game && at >= 0 ? { ...state, members: state.members.map((m, i) => (i === at ? { ...m, ready: true } : m)) } : state;
    }
    case "start":
      return demoActions(state).join.enabled && state.status === "forming" ? { ...state, status: "launching" } : state;
    case "live":
      return state.status === "launching" ? { ...state, status: "playing", tried: { ...state.tried, start: true } } : state;
    case "again":
      return { ...state, status: "forming", game: null, members: state.members.map((m) => ({ ...m, ready: false })) };
    case "say": {
      const text = action.text.trim().slice(0, 200);
      return text ? { ...state, chat: say(state, YOU, text), tried: { ...state.tried, chat: true } } : state;
    }
    case "reply": {
      const friends = state.members.filter((m) => m.name !== YOU);
      const turn = state.chat.length;
      return friends.length ? { ...state, chat: say(state, friends[turn % friends.length].name, REPLIES[turn % REPLIES.length]) } : state;
    }
    case "community":
      return { ...state, community: action.on, invited: [] };
    case "pass":
      // Turning a pass off never removes anyone, the same as a real one ending.
      return { ...state, pass: action.on && state.seats > 0, invited: [] };
  }
}

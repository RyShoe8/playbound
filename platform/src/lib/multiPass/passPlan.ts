import { PARTY_MAX_SIZE } from "@/lib/playTogether/types";
import { plans } from "./plans";

/** One party game, as the pass page lists it. */
export type PassGame = {
  slug: string;
  title: string;
  cover?: string;
  genres: string[];
  /** Search text. */
  words: string;
  /** The most people one party can bring to it. */
  holds: number;
};
export type PassSeats = 0 | (typeof plans)[number]["seats"];

/** The party picker treats an uncurated game the same way, so the page can't promise more. */
export const gameHolds = (maxPlayers?: number | null) =>
  typeof maxPlayers === "number" && maxPlayers > 0 ? maxPlayers : PARTY_MAX_SIZE;

/** Community slots are never guaranteed. A pass covers its own slots even at zero availability. */
export function passFor(people: number, community = 0): PassSeats | null {
  const needed = people - community;
  if (needed <= 0) return 0;
  return plans.find((plan) => plan.seats >= needed)?.seats ?? null;
}

export function partyRange(guaranteed: number, community: number, gameLimit = Infinity) {
  return { guaranteed: Math.min(guaranteed, gameLimit), maximum: Math.min(guaranteed + community, gameLimit) };
}

export function savings(plan: { seats: number; cents: number }) {
  const base = plans[0];
  return Math.round(100 * (1 - (plan.cents * base.seats) / (plan.seats * base.cents)));
}

export const dollars = (cents: number) => "$" + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);

export function passQuestions({ free, boost, exclusives }: { free: number; boost: { enabled: boolean; seats: number }; exclusives: number }) {
  const most = free + plans[plans.length - 1].seats;
  return [
    ["What happens when community slots run out?", "Your pass still covers its guaranteed slots, including you. A 4-slot pass covers four people even when the pool is full. With all " + free + " community slots available, you can bring up to " + (4 + free) + " people in total, subject to the game and room limits."],
    ["Does everyone need a pass?", "No. One person’s pass covers the whole group up to its guaranteed limit. Without a pass, everyone relies on available community slots."],
    ["Do I have to be the host?", "No. Bring your pass to a friend’s party and it grows the same way."],
    ["What if two of us have a pass?", "The larger one counts. Passes don’t add together, so the largest pass guarantees " + (most - free) + " slots and can reach " + most + " with community slots."],
    ["Can I use it in two parties at once?", "No. Your pass works in one party at a time. Join another party and it moves with you."],
    ["Can every game hold a bigger party?", "No. Game limits still apply. A four-player game holds four even with a larger pass. Multi Pass covers PlayBound party slots and cannot reserve space on a third-party server."],
    ["Do my friends need their own copy of the game?", "Usually, yes. Free games are free for everyone. For paid games, each person needs their own copy."],
    ["Is this the same as renting a server?", "No. A pass makes your parties bigger. If you want your own server that stays on when you log off, look at PlayBound hosting." + (boost.enabled ? " Arena includes Crew for up to " + boost.seats + " extra party slots when the community pool has room. Crew and Multi Pass use whichever raises your limit more." : "")],
    ["Can I change or cancel?", "Yes, any time. A bigger pass starts right away and you pay the difference. A smaller pass or a cancellation starts when your current month ends."],
    ["What happens to my party if my pass ends?", "Nobody gets removed. New people can’t join until the party is back to its normal size."],
    ["What do I keep if I cancel?", "Your saves, progress and any games you bought." + (exclusives ? " Games that came with the pass leave your library." : "")],
  ] as const;
}

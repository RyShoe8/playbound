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

/** The smallest pass that seats this many people. Past the largest pass, the largest. */
export function passFor(people: number, free: number): PassSeats {
  if (people <= free) return 0;
  return (plans.find((plan) => free + plan.seats >= people) ?? plans[plans.length - 1]).seats;
}

/** The pass that fills the biggest party any picked game can hold. */
export const passForGames = (games: Pick<PassGame, "holds">[], free: number): PassSeats =>
  games.length ? passFor(Math.max(...games.map((game) => game.holds)), free) : 0;

export const passLabel = (seats: PassSeats) => (seats ? "Pass +" + seats : "Free");
export const dollars = (cents: number) => "$" + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);

export function passQuestions({ free, boost, exclusives }: { free: number; boost: { enabled: boolean; seats: number }; exclusives: number }) {
  const most = free + plans[plans.length - 1].seats;
  return [
    ["Does everyone in the party need a pass?", "No. One person’s pass makes room for the whole party. Your friends can join for free."],
    ["Do I have to be the host?", "No. Bring your pass to a friend’s party and it grows the same way."],
    ["What if two of us have a pass?", "The larger one counts. Passes don’t add together, so the biggest party is " + most + " people."],
    ["Can I use it in two parties at once?", "No. Your pass works in one party at a time. Join another party and it moves with you."],
    ["Can every game hold a bigger party?", "No. Some games stop at 2, 4 or 8 players and a pass can’t change that. Pick your games above to see how many each one holds."],
    ["Do my friends need their own copy of the game?", "Usually, yes. Free games are free for everyone. For paid games, each person needs their own copy."],
    ["Is this the same as renting a server?", "No. A pass makes your parties bigger. If you want your own server that stays on when you log off, look at PlayBound hosting." + (boost.enabled ? " Arena plans come with Party Boost, which adds " + boost.seats + " spots. It doesn’t add to a pass. The larger one counts." : "")],
    ["Can I change or cancel?", "Yes, any time. A bigger pass starts right away and you pay the difference. A smaller pass or a cancellation starts when your current month ends."],
    ["What happens to my party if my pass ends?", "Nobody gets removed. New people can’t join until the party is back to its normal size."],
    ["What do I keep if I cancel?", "Your saves, progress and any games you bought." + (exclusives ? " Games that came with the pass leave your library." : "")],
  ] as const;
}

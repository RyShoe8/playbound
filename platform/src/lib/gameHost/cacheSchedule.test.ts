import { describe, expect, it } from "vitest";
import { cacheHoldsForEvents } from "./cacheSchedule";

const now = new Date("2026-12-22T18:00:00Z");
const at = (minutes: number) => new Date(+now + minutes * 60_000);
const party = { eventType: "party", hostType: "community", gameSlug: "valheim", startsAt: at(35), endsAt: at(155) };

describe("game files prepared for scheduled play", () => {
  it("fetches a scheduled party's game half an hour ahead, not earlier", () => {
    expect(cacheHoldsForEvents([party], now)).toEqual([{ slug: "valheim", until: +at(155) }]);
    expect(cacheHoldsForEvents([{ ...party, startsAt: at(45) }], now)).toEqual([]);
    expect(cacheHoldsForEvents([{ ...party, startsAt: at(-200), endsAt: at(-1) }], now)).toEqual([]);
  });

  it("fetches every tournament game hours ahead", () => {
    const tournament = { eventType: "tournament", hostType: "playbound", gameSlug: "openra", startsAt: at(300), endsAt: at(480),
      additionalGames: [{ gameSlug: "team-fortress-2" }, { gameSlug: "openra" }] };
    expect(cacheHoldsForEvents([tournament], now).map((hold) => hold.slug)).toEqual(["openra", "team-fortress-2"]);
  });

  it("keeps a campaign's games for its whole run", () => {
    const campaign = { eventType: "campaign", hostType: "playbound", gameSlug: "vintage-story", startsAt: at(-20 * 1440), endsAt: at(40 * 1440) };
    expect(cacheHoldsForEvents([campaign, { ...party, gameSlug: "vintage-story" }], now)).toEqual([{ slug: "vintage-story", until: +at(40 * 1440) }]);
  });

  it("does not let player-created events occupy the disk", () => {
    const long = { ...party, eventType: "campaign", startsAt: at(10), endsAt: at(90 * 1440), additionalGames: [{ gameSlug: "rust" }] };
    expect(cacheHoldsForEvents([long], now)).toEqual([{ slug: "valheim", until: +at(250) }]);
    const many = Array.from({ length: 30 }, (_, index) => ({ ...party, gameSlug: "game-" + index }));
    expect(cacheHoldsForEvents(many, now)).toHaveLength(10);
  });
});

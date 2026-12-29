import { describe, expect, it, vi } from "vitest";
import { cardMessage, planCards, planEvents, postedCard } from "../../discord-bot/feed.js";
import { findGames, registerPlay, runPlay } from "../../discord-bot/play.js";
import { pingMessage, worthPinging } from "../../discord-bot/pings.js";

const card = (id: string, text = "1 player waiting") => ({
  key: `party:${id}`, title: "OpenRA", text, button: "Join", imageUrl: null, url: `https://playbound.club/party/${id}?via=discord`,
});
const posted = (id: string, value: ReturnType<typeof card> | null) => ({ id, card: value && postedCard(cardMessage(value)) });

describe("#find-players", () => {
  it("leaves a card that is still right alone", () => {
    expect(planCards([card("a")], [posted("m1", card("a"))])).toEqual({ post: [], edit: [], remove: [] });
  });
  it("edits the Looking to Party card in place without pinging anyone", () => {
    const old = { ...card("a"), key: "looking", title: "1 person is looking to play", text: "OpenRA",
      url: "https://playbound.club/looking-to-party?via=discord", button: "Play together" };
    const named = { ...old, title: "Alex is looking to play" };
    expect(planCards([named], [posted("m1", old)])).toEqual({ post: [], edit: [{ id: "m1", card: named }], remove: [] });
    expect(cardMessage(named).allowedMentions).toEqual({ parse: [] });
    expect(planCards([], [posted("m1", named)]).remove).toEqual(["m1"]);
  });
  it("edits when seats change, posts new parties, and removes finished ones, duplicates and strays", () => {
    const plan = planCards(
      [card("a", "2 players waiting"), card("b")],
      [posted("m1", card("a")), posted("m2", card("a")), posted("m3", card("gone")), posted("m4", null)]);
    expect(plan.edit).toEqual([{ id: "m1", card: card("a", "2 players waiting") }]);
    expect(plan.post).toEqual([card("b")]);
    expect(plan.remove.sort()).toEqual(["m2", "m3", "m4"]);
  });
});

describe("Discord calendar", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");
  const event = { id: "e1", title: "Cup", description: "Text ", startsAt: "2027-01-02T00:00:00Z", endsAt: "2027-01-02T03:00:00Z", url: "https://playbound.club/events/e1" };
  const stored = { id: "d1", location: event.url, name: "Cup", description: "Text", startsAt: Date.parse(event.startsAt), endsAt: Date.parse(event.endsAt), active: false };
  it("creates once and then changes nothing", () => {
    expect(planEvents([event], [], now).create).toHaveLength(1);
    expect(planEvents([event], [stored], now)).toEqual({ create: [], update: [], remove: [] });
  });
  it("follows a new time and removes a cancelled event, but never one that has started", () => {
    expect(planEvents([{ ...event, startsAt: "2027-01-02T01:00:00Z" }], [stored], now).update).toHaveLength(1);
    expect(planEvents([], [stored], now).remove).toEqual(["d1"]);
    expect(planEvents([], [{ ...stored, active: true }], now).remove).toEqual([]);
    expect(planEvents([], [stored], stored.startsAt + 1).remove).toEqual([]);
  });
});

describe("/play", () => {
  const games = [{ slug: "openra", title: "OpenRA" }, { slug: "open-tyrian", title: "OpenTyrian" }, { slug: "0-ad", title: "0 A.D." }];
  it("finds games by slug, title start and any part", () => {
    expect(findGames(games, "openra")[0].slug).toBe("openra");
    expect(findGames(games, "open").map((g: { slug: string }) => g.slug)).toEqual(["openra", "open-tyrian"]);
    expect(findGames(games, "tyrian")[0].slug).toBe("open-tyrian");
    expect(findGames(games, "")).toHaveLength(3);
    expect(findGames(games, "nothing like it")).toEqual([]);
  });
  it("posts a Play link and keeps nothing about the server or person", async () => {
    const insertOne = vi.fn();
    const reply = vi.fn();
    const interaction = { guildId: "someone-else", user: { id: "42" }, options: { getString: () => "openra" }, reply };
    await runPlay(interaction, { games, db: { collection: () => ({ insertOne }) }, homeGuildId: "home", siteUrl: "https://playbound.club" });
    const row = insertOne.mock.calls[0][0];
    expect(Object.keys(row).sort()).toEqual(["_id", "createdAt", "gameSlug", "home", "partyId"]);
    expect(row.home).toBe(false);
    expect(reply.mock.calls[0][0].components[0].components[0].url).toBe(`https://playbound.club/play/${row._id}`);
    expect(row._id).toMatch(/^[A-Za-z0-9_-]{16,32}$/);
  });
  it("turns on personal installs without touching how servers add the bot", async () => {
    const server = { oauth2_install_params: { scopes: ["bot"], permissions: "8" } };
    const rest = { get: vi.fn(async () => ({ integration_types_config: { 0: server } })), patch: vi.fn(), post: vi.fn() };
    await registerPlay(rest, "app");
    expect(rest.patch.mock.calls[0][1].body.integration_types_config[0]).toBe(server);
    rest.get.mockResolvedValue({ integration_types_config: { 0: server, 1: server } } as never);
    await registerPlay(rest, "app");
    expect(rest.patch).toHaveBeenCalledTimes(1);
  });
});

describe("direct messages", () => {
  it("skips reminders that are not about something starting", () => {
    expect(worthPinging({ type: "event_reminder", meta: { kind: "h1" } })).toBe(true);
    expect(worthPinging({ type: "event_reminder", meta: { kind: "h24" } })).toBe(false);
    expect(worthPinging({ type: "server_alert" })).toBe(true);
    expect(worthPinging({ type: "friend_request" })).toBe(false);
  });
  it("only ever links to the site", () => {
    const url = (href: string) => pingMessage({ title: "x", href }, "https://playbound.club").components[0].components[0].url;
    expect(url("/party/1")).toBe("https://playbound.club/party/1");
    expect(url("//evil.example")).toBe("https://playbound.club/friends");
    expect(url("https://evil.example")).toBe("https://playbound.club/friends");
  });
});

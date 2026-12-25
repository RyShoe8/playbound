import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/site", () => ({ IS_PRODUCTION: true, SITE_URL: "https://playbound.club" }));

const abort = () => Object.assign(new Error("This operation was aborted"), { name: "AbortError" });

describe("Discord announcements against a worker that may be asleep", () => {
  beforeEach(() => {
    process.env.DISCORD_BOT_WEBHOOK_URL = "https://bot.example.com/";
    process.env.BOT_WEBHOOK_SECRET = "secret";
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.DISCORD_BOT_WEBHOOK_URL;
    delete process.env.BOT_WEBHOOK_SECRET;
  });

  it("does not retry a real failure, and still swallows it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: "bot exploded" }) });
    vi.stubGlobal("fetch", fetchMock);
    const { requestNewGameDiscordAnnounce } = await import("./discordProvision");
    await expect(requestNewGameDiscordAnnounce({ slug: "hydorah", title: "Hydorah" })).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a timed-out announcement once, which finds the worker awake", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(abort())
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    const { requestNewGameDiscordAnnounce } = await import("./discordProvision");
    await requestNewGameDiscordAnnounce({ slug: "hydorah", title: "Hydorah", tagline: "A shmup", publicationAt: new Date("2026-10-22T12:00:00Z") });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      slug: "hydorah",
      publicationAt: "2026-10-22T12:00:00.000Z",
    });
  });
});

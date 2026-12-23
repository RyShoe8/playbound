import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { readActivity } from "./read";
import { readGamingProfile } from "./readProfile";
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [{ slug: "one", title: "One" }] }));
import { display } from "./display";
import { HOUR } from "./stats";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
it("scopes progress to the account and game and ignores renderer, handoff, incomplete and failed events", async () => {
  const at = Date.now() - HOUR;
  function row(event: string, userId: string, extras = {}, ms = 0) {
    return {
      event,
      userId,
      createdAt: new Date(at + ms),
      properties: { gameSlug: "one", platform: "linux", editionSlug: "remix", ...extras },
    };
  }
  await TelemetryEvent.collection.insertMany([
    row("edition_launched", "a", { partyId: "x", gameplaySessionId: "q" }),
    row("edition_launched", "a", { partyId: "solo" }),
    row("edition_launched", "b", { partyId: "x" }),
    row("edition_launched", "b", { partyId: "x" }),
    row("game_ended", "a", { durationMs: HOUR, gameplaySessionId: "q" }, HOUR),
    row("game_ended", "b", { durationMs: HOUR / 2 }, HOUR),
    row("game_ended", "a", { durationMs: HOUR, incomplete: true }, HOUR),
    row("game_finished", "a", { platform: "launcher", durationMs: HOUR }, HOUR),
    row("game_finished", "a", { platform: "browser", durationMs: HOUR }, HOUR),
    row("save_operation", "a", { operation: "snapshot", outcome: "no-saves" }),
    row("save_operation", "b", { operation: "snapshot", outcome: "captured" }),
    row("save_operation", "a", { operation: "upload", outcome: "uploaded", gameSlug: "other" }),
  ]);
  const a = await readActivity("one", "a", "UTC", 0);
  expect(a).toMatchObject({
    peak: 2,
    average: HOUR * 0.75,
    me: { total: HOUR, sessions: 2, parties: 1, saved: false, triedEdition: true },
  });
  expect(
    display(a, "UTC")
      .badges.filter((b) => b.unlocked)
      .map((b) => b.name),
  ).toContain("Partier");
  const profile = await readGamingProfile("a");
  expect(profile).toMatchObject({ games: 1, total: HOUR, sessions: 2, parties: 1 });
  expect(profile.medals.map(m => m.name).sort()).toEqual(
    display(a, "UTC").badges.filter(b => b.unlocked).map(b => b.name).sort(),
  );
  expect((await readActivity("one", "b", "UTC", 0)).me?.saved).toBe(true);
  expect(display(await readActivity("one", null, "UTC", 0), "UTC")).toMatchObject({
    personal: null,
    earned: 0,
  });
});

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import PlatformEvent from "@/lib/models/PlatformEvent";
import { Tournament, TournamentMatch, TournamentParticipant, TournamentTeam } from "@/lib/models/Tournament";
import { generateSingleElimBracket } from "./bracket";
import { createPlatformEvent, eventCreateSchema } from "./service";

vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/catalog", () => ({ getGame: async () => ({ features: ["Multiplayer"] }) }));

let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: "bracket_minimum" });
  await Promise.all([PlatformEvent.init(), Tournament.init(), TournamentMatch.init(),
    TournamentParticipant.init(), TournamentTeam.init()]);
}, 60_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function setup(options: Record<string, unknown> = {}) {
  const body = eventCreateSchema.parse({
    title: "Test bracket", eventType: "tournament", gameSlug: "valorant",
    startsAt: new Date().toISOString(), ...options,
  });
  const event = await createPlatformEvent(body, String(new Types.ObjectId()));
  return Tournament.findOne({ eventId: event._id }).orFail();
}

async function addTeam(tournamentId: string, size = 5, checkedIn = size) {
  const ids = Array.from({ length: size }, () => new Types.ObjectId());
  const team = await TournamentTeam.create({
    tournamentId, name: "Team " + ids[0], captainUserId: ids[0], memberUserIds: ids,
  });
  await TournamentParticipant.insertMany(ids.map((userId, i) => ({
    tournamentId, teamId: team._id, userId, state: i < checkedIn ? "checked_in" : "registered",
  })));
  return ids;
}

it("requires four complete 5v5 rosters and lets the organizer retry after check-in", async () => {
  const t = await setup();
  expect(t.teamSize).toBe(5);
  const tournamentId = String(t._id);
  for (let i = 0; i < 3; i++) await addTeam(tournamentId);
  const last = await addTeam(tournamentId, 5, 4);
  await addTeam(tournamentId, 1); // 20 checked in, but only three teams are ready.
  await expect(generateSingleElimBracket(tournamentId)).rejects.toMatchObject({
    status: 400, message: expect.stringMatching(/4 full teams of 5 .*checked in: 3/),
  });
  expect(await TournamentMatch.countDocuments({ tournamentId })).toBe(0);
  expect(await TournamentParticipant.countDocuments({ tournamentId, userId: null })).toBe(0);
  expect((await Tournament.findById(t._id))?.bracketGeneratedAt).toBeNull();

  await TournamentParticipant.updateOne({ tournamentId, userId: last[4] }, { state: "checked_in" });
  for (let i = 0; i < 2; i++) {
    await expect(generateSingleElimBracket(tournamentId)).resolves.toEqual({ matches: 3 });
  }
  expect(await TournamentMatch.countDocuments({ tournamentId })).toBe(3);
});

it("rejects undersized settings before publishing and catches legacy team sizes", async () => {
  await expect(setup({ teamSize: 4 })).rejects.toMatchObject({ status: 400 });
  await expect(setup({ maxParticipants: 19 })).rejects.toMatchObject({ status: 400 });
  const t = await setup();
  await Tournament.updateOne({ _id: t._id }, { teamSize: 1 });
  await expect(generateSingleElimBracket(String(t._id))).rejects.toThrow("4 full teams of 5");
});

it("counts registered teams when check-in is off, including secondary VALORANT events", async () => {
  const t = await setup({ gameSlug: "xonotic", additionalGames: [{ gameSlug: "valorant" }], checkInRequired: false });
  const id = String(t._id);
  for (let i = 0; i < 3; i++) await addTeam(id, 5, 0);
  await expect(generateSingleElimBracket(id)).rejects.toThrow("fully registered: 3");
  await addTeam(id, 5, 0);
  await expect(generateSingleElimBracket(id)).resolves.toEqual({ matches: 3 });
});

it("still seeds two full teams in another game", async () => {
  const t = await setup({ gameSlug: "xonotic", teamSize: 5 });
  const id = String(t._id);
  await addTeam(id);
  await addTeam(id);
  await expect(generateSingleElimBracket(id)).resolves.toEqual({ matches: 1 });
});

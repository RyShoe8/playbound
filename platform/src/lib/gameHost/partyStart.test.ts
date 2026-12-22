import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeInstall } from "./installText";
import { computePartyActions } from "@/lib/playTogether/partyActions";

const listHostRooms = vi.fn();
const updateOne = vi.fn();
vi.mock("./client", () => ({ listHostRooms: () => listHostRooms() }));
vi.mock("@/lib/models/Party", () => ({ default: { updateOne: (...args: unknown[]) => updateOne(...args) } }));

const install = { phase: "downloading" as const, bytesDone: 5e9, bytesTotal: 20e9, readyAt: 1_000_000 + 9 * 60_000 };
const pendingAt = new Date(1_000_000);
const hosted = { status: "pending" as const, pendingAt };
const room = { roomId: "room_1", partyId: "p1", host: "203.0.113.10", port: 2100, gameSlug: "openra", name: "Friday" };
const party = { _id: "p1", gameSlug: "openra", editionSlug: null, status: "forming", hosted };

describe("a party server that is still starting", () => {
  beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); updateOne.mockResolvedValue({ modifiedCount: 1 }); });

  it("shows the download without writing to the party", async () => {
    const { withPartyStart } = await import("./partyStart");
    listHostRooms.mockResolvedValue({ ok: true, rooms: [], starts: { p1: { status: "pending", install } } });
    expect((await withPartyStart(party)).hosted).toEqual({ ...hosted, install });
    await withPartyStart(party);
    expect(listHostRooms).toHaveBeenCalledTimes(1);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("picks up a room that became ready after the website stopped waiting", async () => {
    const { withPartyStart } = await import("./partyStart");
    listHostRooms.mockResolvedValue({ ok: true, rooms: [room], starts: {} });
    expect((await withPartyStart(party)).hosted).toMatchObject({ status: "ready", roomId: "room_1", host: "203.0.113.10", port: 2100 });
    expect(updateOne.mock.calls[0][0]).toEqual({ _id: "p1", gameSlug: "openra", "hosted.status": "pending", "hosted.pendingAt": pendingAt });
  });

  it("leaves a party alone when it changed since it was read, or is not pending", async () => {
    const { withPartyStart } = await import("./partyStart");
    listHostRooms.mockResolvedValue({ ok: true, rooms: [room], starts: {} });
    updateOne.mockResolvedValue({ modifiedCount: 0 });
    expect(await withPartyStart(party)).toBe(party);
    const ready = { ...party, hosted: { status: "ready" } };
    expect(await withPartyStart(ready)).toBe(ready);
    expect(listHostRooms).toHaveBeenCalledTimes(1);
  });

  it("tells a new failure from an old one, and a lost start from a slow one", async () => {
    const { partyStartOutcome, PARTY_START_LOST_MS } = await import("./partyStart");
    const at = (now: number, starts: object | undefined, rooms: object[] = []) =>
      partyStartOutcome("p1", "openra", hosted, { ok: true, rooms, starts } as never, now);
    const now = 1_010_000;
    expect(at(now, { p1: { status: "failed", error: "No port", at: 1_005_000 } })).toEqual({ kind: "failed", error: "No port" });
    expect(at(now, { p1: { status: "failed", error: "Earlier", at: 900_000 } }).kind).toBe("waiting");
    expect(at(now, {}).kind).toBe("waiting");
    expect(at(1_000_001 + PARTY_START_LOST_MS, {}).kind).toBe("failed");
    // An older agent does not report starts, and another game's room is not this one's.
    expect(at(1_000_001 + PARTY_START_LOST_MS, undefined).kind).toBe("waiting");
    expect(at(now, {}, [{ ...room, gameSlug: "openttd" }]).kind).toBe("waiting");
    expect(partyStartOutcome("p1", "openra", hosted, { ok: false, error: "down" }, now).kind).toBe("waiting");
  });
});

describe("install progress wording", () => {
  const now = 1_000_000;
  it("gives sizes, a percentage and an approximate time", () => {
    expect(describeInstall(install, now)).toEqual({ title: "Installing game files · 5.0 GB of 20.0 GB", ready: "Ready in about 9 minutes", percent: 25 });
    expect(describeInstall({ ...install, readyAt: now + 125 * 60_000 }, now).ready).toBe("Ready in about 2 h 5 min");
    expect(describeInstall({ ...install, bytesDone: 20e9, readyAt: now + 61_000 }, now)).toMatchObject({ percent: 99, ready: "Ready in about 1 minute" });
  });
  it("does not invent a number it does not have", () => {
    expect(describeInstall({ phase: "downloading", bytesDone: 0, bytesTotal: null, readyAt: null }, now)).toMatchObject({ percent: null, ready: "Working out how long this will take" });
    expect(describeInstall({ phase: "downloading", bytesDone: 0, bytesTotal: 3e8, readyAt: null }, now)).toEqual({ title: "Installing game files · 300 MB", percent: null, ready: "Taking a little longer than usual" });
    expect(describeInstall({ phase: "starting", bytesDone: null, bytesTotal: null, readyAt: now + 20_000 }, now)).toEqual({ title: "Starting the game", percent: null, ready: "Ready in less than a minute" });
  });
  it("reaches launchers as a sentence", () => {
    const actions = computePartyActions({ viewerId: "a", leaderId: "a", gameSlug: "openra", status: "forming", members: [{ userId: "a", ready: true }],
      hosted: { enabled: true, status: "pending", install: { ...install, readyAt: Date.now() + 9 * 60_000 } } });
    expect(actions.notes[0]).toMatchObject({ tone: "info", text: "Installing game files · 5.0 GB of 20.0 GB (25%). Ready in about 9 minutes." });
    expect(actions.notes[0].install?.bytesTotal).toBe(20e9);
  });
});

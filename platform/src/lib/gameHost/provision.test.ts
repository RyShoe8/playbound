import { beforeEach, describe, expect, it, vi } from "vitest";
import { hostedPayloadFromDoc } from "./provision";

describe("hostedPayloadFromDoc", () => {
  it("advertises a server only for the matching multiplayer edition", () => {
    expect(hostedPayloadFromDoc("rimworld", "dedicated", null, "rimworld-together").enabled).toBe(true);
    expect(hostedPayloadFromDoc("rimworld", "dedicated", null, null).enabled).toBe(false);
    expect(hostedPayloadFromDoc("deus-ex-goty-edition", "dedicated", null, "gmdx").enabled).toBe(false);
  });
  it("withholds connection details until the room is ready", () => {
    const payload = hostedPayloadFromDoc("freedoom", "dedicated", {
      status: "pending",
      host: "203.0.113.10",
      port: 10666,
      name: "Allocated but still loading",
      roomCode: "early-code",
    });

    expect(payload.host).toBeNull();
    expect(payload.port).toBeNull();
    expect(payload.name).toBeNull();
    expect(payload.roomCode).toBeNull();
  });

  it("gives MWLL players the exact browser name only after readiness", () => {
    const slug = "mechwarrior-living-legends";
    const room = { host: "203.0.113.10", port: 28560, name: "Friday-abcdef" };
    for (const status of ["none", "pending", "failed", "ready"] as const) {
      const data = hostedPayloadFromDoc(slug, "dedicated", { ...room, status });
      expect(data.steps.join(" ").includes(room.name)).toBe(status === "ready");
    }
  });

  it("exposes connection details once the room is ready", () => {
    const payload = hostedPayloadFromDoc("freedoom", "dedicated", {
      status: "ready",
      host: "203.0.113.10",
      port: 10666,
      name: "Ready room",
    });

    expect(payload.host).toBe("203.0.113.10");
    expect(payload.port).toBe(10666);
    expect(payload.name).toBe("Ready room");
  });
});

/**
 * Settings chosen before the room existed have to reach the agent at spawn, or
 * the pre-launch phase is a form that does nothing — the host would still have
 * to start a room on the wrong map and restart it to fix that, which is the
 * disconnection the whole phase exists to avoid.
 */
describe("starting a room with what the host planned", () => {
  const created: Array<Record<string, unknown>> = [];

  beforeEach(() => {
    created.length = 0;
    vi.resetModules();
  });

  async function provisionWith(settings: Record<string, unknown>, gameSlug = "openra") {
    vi.doMock("./client", () => ({
      isGameHostConfigured: () => true,
      listHostRooms: async () => ({ ok: true as const, rooms: [] }),
      deleteHostRoom: async () => true,
      createHostRoom: async (opts: Record<string, unknown>) => {
        created.push(opts);
        return { roomId: "room_a", host: "203.0.113.10", port: 2100, name: "PlayBound.club Party" };
      },
    }));
    vi.doMock("@/lib/playTogether/partyTelemetry", () => ({
      partyEventProps: () => ({}),
      trackPartyEvent: () => {},
      trackPartyFailure: () => {},
      trackPartyOk: () => {},
    }));
    const { provisionPartyHost } = await import("./provision");
    const party = {
      _id: { toString: () => "party1" },
      gameSlug,
      editionSlug: null,
      openRaMod: "ra",
      hosted: { status: "none", settings },
      save: async () => {},
    };
    await provisionPartyHost(party as unknown as Parameters<typeof provisionPartyHost>[0]);
    return created[0];
  }

  it("sends the MWLL party name and enforces the server cap at allocation", async () => {
    vi.doMock("@/lib/models/CommunityHostingConfig", () => ({
      default: { findOne: () => ({ select: () => ({ lean: async () => ({ maxPlayersPerServer: 64 }) }) }) },
    }));
    try {
      const opts = await provisionWith({ maxPlayers: 100 }, "mechwarrior-living-legends");
      expect(opts).toMatchObject({
        name: "PlayBound Server-party1",
        settings: { maxPlayers: 32 },
        gameSlug: "mechwarrior-living-legends",
      });
    } finally {
      vi.doUnmock("@/lib/models/CommunityHostingConfig");
    }
  });

  it("hands the planned values to the agent", async () => {
    const opts = await provisionWith({ "Server.LockBots": true });
    expect(opts?.settings).toEqual({ "Server.LockBots": true });
  });

  it("drops anything the game no longer declares", async () => {
    // Profiles change between the save and the launch; a stale key must not be
    // handed to the agent as though the game still understood it.
    const opts = await provisionWith({ "Server.LockBots": true, "Server.Gone": "x" });
    expect(opts?.settings).toEqual({ "Server.LockBots": true });
  });

  it("sends nothing at all when the host planned nothing", async () => {
    const opts = await provisionWith({});
    expect(opts?.settings).toBeUndefined();
  });

  it("uses the party name as the room name when present", async () => {
    vi.doMock("./client", () => ({
      isGameHostConfigured: () => true,
      listHostRooms: async () => ({ ok: true as const, rooms: [] }),
      deleteHostRoom: async () => true,
      createHostRoom: async (opts: Record<string, unknown>) => {
        created.push(opts);
        return { roomId: "room_b", host: "203.0.113.10", port: 2100, name: opts.name };
      },
    }));
    const { provisionPartyHost } = await import("./provision");
    const party = {
      _id: { toString: () => "party_named" },
      gameSlug: "openra",
      name: "Custom Game Session",
      hosted: { status: "none", settings: {} },
      save: async () => {},
    };
    await provisionPartyHost(party as unknown as Parameters<typeof provisionPartyHost>[0]);
    const latest = created[created.length - 1];
    expect(latest?.name).toBe("Custom Game Session");
  });
});

describe("a start that outlives the website's request", () => {
  async function interruptedWith(starts: object | undefined) {
    vi.resetModules();
    vi.doMock("./client", () => ({
      isGameHostConfigured: () => true,
      listHostRooms: async () => ({ ok: true as const, rooms: [], starts }),
      deleteHostRoom: async () => true,
      createHostRoom: async () => ({ error: "The operation was aborted due to timeout", interrupted: true }),
    }));
    const { provisionPartyHost } = await import("./provision");
    const party = { _id: { toString: () => "party1" }, gameSlug: "openra", hosted: { status: "none", settings: {} } as Record<string, unknown>, save: async () => {} };
    expect(await provisionPartyHost(party as unknown as Parameters<typeof provisionPartyHost>[0])).toBe(false);
    return party.hosted;
  }
  it("stays pending while the host is still installing the game", async () => {
    expect(await interruptedWith({ party1: { status: "pending", install: null } })).toMatchObject({ status: "pending", error: null });
  });
  it("fails when the host is not working on it", async () => {
    for (const starts of [{}, undefined]) expect((await interruptedWith(starts)).status).toBe("failed");
  });
});

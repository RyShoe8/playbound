import { afterEach, expect, it, vi } from "vitest";
import { stopManagedHostRoom, fetchRimworldBrowser, listManagedHostRooms, requestManagedHostRoom, s3ArchiveStatusOnHost } from "./client";

it("surfaces failed archive jobs from older agents so the UI stops polling and permits retry", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  const failure = { status: "failed", error: "Archive source returned HTTP 403", sizeBytes: 123 };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(failure, { status: 400 })));
  expect(await s3ArchiveStatusOnHost("games/wreckage/fixed/file.zip")).toEqual(failure);
});

it("does not treat an unauthorized status request as a failed archive job", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "failed", error: "Unauthorized" }, { status: 401 })));
  expect(await s3ArchiveStatusOnHost("games/example/file.zip")).toBeNull();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it.each([{}, { rooms: [] }, { rooms: null, jobs: {} }, { rooms: [], jobs: [] }])("rejects incomplete snapshots: %j", async (body) => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
  expect(await listManagedHostRooms()).toEqual({ ok: false, error: "Game host returned an incomplete managed-runtime snapshot" });
});
it("accepts an empty fleet and preserves stop evidence", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  const body = { rooms: [], jobs: { test: { status: "stopped", at: 1 } } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
  expect(await listManagedHostRooms()).toEqual({ ok: true, ...body });
});
it("reports a missing RimWorld server install without exposing arbitrary agent errors", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ error: "RimWorld Together is not installed" }, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ error: "private path /etc/secret" }, { status: 502 }));
  vi.stubGlobal("fetch", fetch);
  await expect(fetchRimworldBrowser()).rejects.toThrow("RimWorld Together is not installed");
  await expect(fetchRimworldBrowser()).rejects.toThrow("RimWorld server browser is unavailable");
});

it("keeps a managed start pending when the agent connection drops mid-response", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  const opts = { communityServerId: "a".repeat(24), gameSlug: "counter-strike-2", name: "PlayBound.Club Community Server" };
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("terminated", { cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }) })));
  expect(await requestManagedHostRoom(opts)).toMatchObject({ status: "pending" });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) })));
  expect(await requestManagedHostRoom(opts)).toEqual({ status: "failed", error: "fetch failed" });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError")));
  expect(await requestManagedHostRoom(opts)).toMatchObject({ status: "failed" });
});

it("allows the private worker to save before the web stop request expires", async () => {
  vi.stubEnv("GAME_HOST_URL", "http://agent.test");
  vi.stubEnv("GAME_HOST_SECRET", "test-only");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true })));
  const timeout = vi.spyOn(AbortSignal, "timeout");
  try {
    expect(await stopManagedHostRoom("room")).toEqual({ ok: true });
    expect(timeout).toHaveBeenCalledWith(60_000);
  } finally {
    timeout.mockRestore();
  }
});

import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ claim: vi.fn(), apply: vi.fn(), complete: vi.fn(), create: vi.fn(), heartbeat: vi.fn(), ready: vi.fn(), connect: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: mocks.connect }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: {} }));
vi.mock("@/lib/editions", () => ({ listAllEditionsForGame: vi.fn() }));
vi.mock("@/lib/mods", () => ({ listMods: vi.fn() }));
vi.mock("@/lib/integrations/report.server", () => ({ loadIntegrationReport: vi.fn() }));
vi.mock("@/lib/integrations/runs.server", async () => {
  class RunError extends Error { constructor(message: string, public status = 400) { super(message); } }
  return { RunError, claimNextRun: mocks.claim, applyToRun: mocks.apply, completeRun: mocks.complete, createGameForRun: mocks.create, heartbeatRun: mocks.heartbeat, markServerReady: mocks.ready };
});
import { GET, POST } from "./route";

const secret = "test-secret";
function request(method: string, query: string, body = "") {
  const path = `/api/integrations/nucleas/games${query}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  return new Request(`https://playbound.club${path}`, {
    method,
    ...(method === "GET" ? {} : { body }),
    headers: { "x-nucleas-timestamp": timestamp, "x-nucleas-signature": createHmac("sha256", secret).update(`${timestamp}.${method}.${path}.${body}`).digest("hex") },
  });
}

beforeEach(() => { vi.resetAllMocks(); process.env.NUCLEAS_ROUNDUP_SECRET = secret; });

describe("nucleas games endpoint", () => {
  it("fails closed without config or a valid signature", async () => {
    delete process.env.NUCLEAS_ROUNDUP_SECRET;
    expect((await POST(request("POST", "?op=claim"))).status).toBe(503);
    process.env.NUCLEAS_ROUNDUP_SECRET = secret;
    expect((await POST(new Request("https://playbound.club/api/integrations/nucleas/games?op=claim", { method: "POST" }))).status).toBe(401);
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("claims the next run", async () => {
    mocks.claim.mockResolvedValue({ run: { id: "r1" }, leaseId: "lease-1" });
    const res = await POST(request("POST", "?op=claim"));
    expect(await res.json()).toMatchObject({ run: { id: "r1" }, leaseId: "lease-1" });
  });

  it("refuses a publish attempt in an apply", async () => {
    const body = JSON.stringify({ slug: "g", leaseId: "lease-123456", fields: { status: "published" } });
    const res = await POST(request("POST", "?op=apply", body));
    expect(res.status).toBe(400);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("passes the run's own refusals through", async () => {
    const { RunError } = await import("@/lib/integrations/runs.server");
    mocks.apply.mockRejectedValue(new RunError("This run no longer holds its lease", 409));
    const res = await POST(request("POST", "?op=apply", JSON.stringify({ slug: "g", leaseId: "lease-123456", fields: { tagline: "x" } })));
    expect(res.status).toBe(409);
    expect(mocks.apply.mock.calls[0][0].fields).toEqual({ tagline: "x" });
  });

  it("marks a merged server recipe ready", async () => {
    mocks.ready.mockResolvedValue({ slug: "g", ready: true });
    const res = await POST(request("POST", "?op=server_ready", JSON.stringify({ slug: "g", evidence: "https://github.com/o/r/pull/1" })));
    expect(res.status).toBe(200);
    expect(mocks.ready).toHaveBeenCalledWith("g", "https://github.com/o/r/pull/1");
  });

  it("rejects unknown operations", async () => {
    expect((await POST(request("POST", "?op=publish", "{}"))).status).toBe(400);
    expect((await GET(request("GET", "?op=queue"))).status).toBe(400);
  });
});

import { describe, expect, it } from "vitest";
import {
  applyInputSchema,
  applySet,
  createInputSchema,
  leaseHeld,
  pipelineFieldsSchema,
  statusAfterRun,
  writeRefusal,
} from "./pipeline";

const now = new Date("2026-12-09T12:00:00Z");

describe("pipeline write contract", () => {
  it("keeps only the fields that were sent, without schema defaults", () => {
    expect(pipelineFieldsSchema.parse({ tagline: "Hi" })).toEqual({ tagline: "Hi" });
  });

  it("refuses fields outside the allowlist", () => {
    expect(pipelineFieldsSchema.safeParse({ status: "published" }).success).toBe(false);
    expect(pipelineFieldsSchema.safeParse({ published: true }).success).toBe(false);
    expect(pipelineFieldsSchema.safeParse({ slug: "other" }).success).toBe(false);
    expect(pipelineFieldsSchema.safeParse({ ownerUserId: "x" }).success).toBe(false);
  });

  it("never moves a game past testing", () => {
    expect(statusAfterRun("draft")).toBe("testing");
    expect(statusAfterRun("watchlist")).toBe("testing");
    expect(statusAfterRun("testing")).toBe("testing");
    expect(statusAfterRun("ready")).toBe("ready");
    expect(statusAfterRun("published")).toBe("published");
  });

  it("refuses every write to a published game", () => {
    expect(writeRefusal("published")).toMatch(/catalog wave/);
    expect(writeRefusal("testing")).toBeNull();
  });

  it("writes dotted paths and stamps the tested date", () => {
    const input = applyInputSchema.parse({
      slug: "game",
      leaseId: "lease-123456",
      fields: { tagline: "New", qualityBar: { genuinelyFree: true, verdict: "Great", lastVerified: "2001-01-01" } },
      integrations: { couch: { mode: "online" } },
      steps: { couch: { status: "live", detail: "Hotseat works over Connect" } },
    });
    const set = applySet(input, now);
    expect(set.tagline).toBe("New");
    expect((set.qualityBar as { lastVerified: string }).lastVerified).toBe("2026-12-09");
    expect(set["integrations.couch"]).toEqual({ mode: "online" });
    expect(set["integrations.status.couch"]).toMatchObject({ status: "live", checkedAt: now.toISOString() });
    expect(set).not.toHaveProperty("integrations");
    expect(set.adminUpdatedAt).toBe(now);
  });

  it("writes researched controls as verified", () => {
    const input = applyInputSchema.parse({
      slug: "g",
      leaseId: "lease-123456",
      controls: { schemes: [{ scheme: "keyboard", supported: true, verified: true, bindings: [{ action: "Jump", input: "Space" }] }] },
    });
    expect((applySet(input, now).controls as { schemes: { verified: boolean }[] }).schemes[0].verified).toBe(true);
  });

  it("writes nothing for an empty apply", () => {
    expect(applySet(applyInputSchema.parse({ slug: "g", leaseId: "lease-123456" }), now)).toEqual({});
  });

  it("refuses stored status through the integrations path", () => {
    expect(
      applyInputSchema.safeParse({ slug: "g", leaseId: "lease-123456", integrations: { status: {} } }).success
    ).toBe(false);
  });

  it("needs the basics to create a game", () => {
    const ok = createInputSchema.safeParse({
      leaseId: "lease-123456",
      slug: "new-game",
      fields: { title: "New", tagline: "t", description: "d", developerSlug: "dev", license: "MIT", releaseYear: 2020, website: "https://example.com" },
    });
    expect(ok.success).toBe(true);
    const missing = createInputSchema.safeParse({ leaseId: "lease-123456", slug: "new-game", fields: { title: "New" } });
    expect(missing.success).toBe(false);
  });

  it("holds a lease only while running, matching and unexpired", () => {
    const later = new Date(now.getTime() + 1000);
    expect(leaseHeld({ state: "running", leaseId: "a", leaseUntil: later }, "a", now)).toBe(true);
    expect(leaseHeld({ state: "running", leaseId: "a", leaseUntil: later }, "b", now)).toBe(false);
    expect(leaseHeld({ state: "running", leaseId: "a", leaseUntil: now }, "a", now)).toBe(false);
    expect(leaseHeld({ state: "done", leaseId: "a", leaseUntil: later }, "a", now)).toBe(false);
  });
});

describe("legacy unverified statuses", () => {
  it("read as live", async () => {
    const { integrationStatusEntrySchema } = await import("./catalogConfig");
    expect(integrationStatusEntrySchema.parse({ status: "unverified", detail: "old" }).status).toBe("live");
  });
});

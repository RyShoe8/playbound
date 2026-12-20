import { expect, it } from "vitest";
import { commandSchema, publishedEvidence, transition, type Scope, type Evidence } from "./evidence";
import { applicable } from "./store";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";

const scope: Scope = { entity: "game", target: "one", game: "one", platform: "All", topic: "saves" };
const input: Evidence = { observed: "2026-06-01", expires: "2026-07-01", version: "1",
  kind: "documented", answer: "Use the game menu.", sourceLabel: "Manual", source: "https://example.org/manual",
  limitations: "Single-player only.", details: ["Close the game", "Make a backup", "Verify the backup"], guide: true };
const now = new Date("2026-06-10");
const submit = { scope, action: "submit" as const, input, revision: 0 };
const approve = { scope, action: "approve" as const, revision: 1, reason: "Checked" };
const draft = transition(null, submit, "writer", now);
const live = transition(draft, approve, "editor", now);
const item = publishedEvidence(live, now)!;
it("keeps pending edits private until a different reviewer approves", () => {
  expect(publishedEvidence(draft, now)).toBeUndefined();
  expect(() => transition(draft, approve, "writer", now)).toThrow();
  expect(() => transition(live, approve, "other", now)).toThrow();
  expect(item).toEqual({ ...input, scope, published: now.toISOString() });
  const revision = transition(live, { ...submit, input: { ...input, answer: "New" }, revision: 2 }, "writer", now);
  expect(publishedEvidence(revision, now)).toEqual(item);
  expect(publishedEvidence(transition(revision, { ...approve, revision: 3, action: "reject" }, "editor", now), now)).toEqual(item);
  expect(publishedEvidence(transition(revision, { ...approve, revision: 3, action: "retract" }, "editor", now), now)).toBeUndefined();
});
it("rejects unsafe links, invalid dates and unrecognized fields", () => {
  for (const delta of [{ source: "javascript:alert(1)" }, { source: "https://example.org/?key=secret" },
    { source: "https://user:pass@site.test/" }, { observed: "2026-02-30" }, { note: "internal" }]) {
    expect(commandSchema.safeParse({ ...submit, input: { ...input, ...delta } }).success).toBe(false);
  }
});
it("withholds stale, unreviewed and thin guides", () => {
  expect(publishedEvidence(live, new Date(input.expires))).toBeUndefined();
  expect(publishedEvidence(live, new Date(input.observed))).toBeUndefined();
  for (const delta of [{ details: ["x","x","x"] }, { expires: "2027-01-01" }, { kind: "tested" }, { kind: "reported" }] as Partial<Evidence>[]) {
    expect(() => transition(null, { ...submit, input: { ...input, ...delta } }, "writer", now)).toThrow();
  }
});
it("gates claims on the correct public subject, release and choice", () => {
  const game = { slug: "one", status: "published", launcherInstall: { detectedVersion: "1" } } as Game;
  expect(applicable(item, { game })).toBe(true);
  expect(applicable(item, { game: { ...game, status: "testing" } })).toBe(false);
  expect(applicable(item, { game: { ...game, launcherInstall: { detectedVersion: "2" } } as Game })).toBe(false);
  const edition = { gameSlug: "one", slug: "two", status: "active", visibility: "public" } as Edition;
  expect(applicable(item, { game, edition })).toBe(false);
  expect(applicable({ ...item, recommendedEdition: "two" }, { game, editions: [edition] })).toBe(true);
  expect(applicable({ ...item, recommendedEdition: "two" }, { game, editions: [] })).toBe(false);
});

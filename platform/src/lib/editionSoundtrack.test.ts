import { describe, expect, it } from "vitest";
import { editionUpdateSchema } from "@/lib/editionPayload";
import { editionToDraft } from "@/lib/editionDraft";
import { mapSoundtrack } from "@/lib/soundtrack";
import EditionModel from "@/lib/models/Edition";
import type { Edition } from "@/lib/editionTypes";

const base = { gameSlug: "game", slug: "custom", name: "Custom", installMethod: "steam", installConfig: { steam: { appId: "123" } } };
const soundtrack = { composers: ["Composer"], summary: "An original score for this edition.", includedWithGame: null, includedNote: null, links: [{ kind: "free", label: "Official album", url: "https://example.org/music", price: null }] };

describe("edition soundtrack", () => {
  it("preserves omitted music when older clients save an edition", () => {
    const parsed = editionUpdateSchema.parse(base);
    expect(Object.hasOwn(parsed, "soundtrack")).toBe(false);
  });
  it("supports an explicit clear without inventing base-game music", () => {
    expect(editionUpdateSchema.parse({ ...base, soundtrack: null }).soundtrack).toBeNull();
    expect(mapSoundtrack(null)).toBeUndefined();
  });
  it("retains custom credits and links through database and admin serialization", () => {
    const parsed = editionUpdateSchema.parse({ ...base, soundtrack });
    const stored = new EditionModel(parsed).toObject();
    expect(mapSoundtrack(stored.soundtrack)).toEqual(soundtrack);
    const draft = editionToDraft({ ...stored, soundtrack: mapSoundtrack(stored.soundtrack), branding: {}, links: {}, requirements: {} } as unknown as Edition);
    expect(draft.soundtrack).toEqual(soundtrack);
  });
  it("rejects unsafe soundtrack links", () => {
    expect(() => editionUpdateSchema.parse({ ...base, soundtrack: { ...soundtrack, links: [{ kind: "free", label: "Bad", url: "javascript:alert(1)" }] } })).toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { soundtrackSchema } from "@/lib/gamePayload";

describe("soundtrackSchema", () => {
  it("collapses an untouched editor block to null", () => {
    expect(soundtrackSchema.parse({ composers: [""], summary: "", includedWithGame: null, includedNote: "", links: [{ kind: "paid", label: "", url: "" }] })).toBeNull();
    expect(soundtrackSchema.parse(undefined)).toBeNull();
  });

  it("keeps filled fields and normalises blanks", () => {
    expect(soundtrackSchema.parse({
      composers: ["Lena Raine", " "],
      summary: "",
      includedWithGame: true,
      links: [{ kind: "paid", label: "Bandcamp", url: "https://example.bandcamp.com/album/x", price: "" }],
    })).toEqual({
      composers: ["Lena Raine"],
      summary: null,
      includedWithGame: true,
      includedNote: null,
      links: [{ kind: "paid", label: "Bandcamp", url: "https://example.bandcamp.com/album/x", price: null }],
    });
  });

  it("keeps credit links only for people still credited", () => {
    const url = "https://example.com/";
    expect(soundtrackSchema.parse({
      composers: ["Lena Raine", "Paul Mogg"],
      composerLinks: [{ composer: "Lena Raine", url }, { composer: "Removed", url }, { composer: "Paul Mogg", url: "" }],
    })?.composerLinks).toEqual([{ composer: "Lena Raine", url }]);
    expect(soundtrackSchema.safeParse({
      composers: ["A"], composerLinks: [{ composer: "A", url: "javascript:alert(1)" }],
    }).success).toBe(false);
  });

  it("rejects non-http links", () => {
    expect(() => soundtrackSchema.parse({ links: [{ kind: "free", label: "x", url: "javascript:alert(1)" }] })).toThrow();
  });

  it("preserves larger credited ensembles while bounding payload size", () => {
    const composers = Array.from({ length: 17 }, (_, index) => `Composer ${index + 1}`);
    expect(soundtrackSchema.parse({ composers })?.composers).toEqual(composers);
    expect(soundtrackSchema.safeParse({ composers: Array.from({ length: 33 }, () => "Composer") }).success).toBe(false);
  });
});

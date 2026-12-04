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

  it("rejects non-http links", () => {
    expect(() => soundtrackSchema.parse({ links: [{ kind: "free", label: "x", url: "javascript:alert(1)" }] })).toThrow();
  });
});

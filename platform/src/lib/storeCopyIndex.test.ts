import { describe, it, expect } from "vitest";
import { storeCopyIndex } from "../../public/library-owned/gameIdentity.mjs";

describe("cross-store product identity", () => {
  it("respects a known app ID, even if the name changes", () => {
    const match = storeCopyIndex([{ slug: "portal", title: "Portal", steamAppId: 400 }]);
    expect(match("custom-steam-400", "Portal (2007)")).toBe("portal");
    expect(match("custom-gog-5", "Portal")).toBe("portal");
    expect(match("custom-steam-450", "Portal", "portal")).toBe("custom-steam-450");
  });
  it("merges a store copy once and keeps ambiguous products distinct", () => {
    const match = storeCopyIndex([]);
    expect(match("custom-steam-1","Puzzle")).toBe("custom-steam-1");
    expect(match("custom-gog-1","Puzzle")).toBe("custom-steam-1");
    expect(match("custom-steam-2","Puzzle")).toBe("custom-steam-2");
    expect(match("custom-epic-1","Puzzle")).toBe("custom-epic-1");
    expect(match("custom-gog-1","Retitled")).toBe("custom-steam-1");
  });
});

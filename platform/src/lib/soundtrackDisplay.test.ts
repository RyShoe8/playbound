import { describe, expect, it } from "vitest";
import { creditParts, linkParts } from "./soundtrackDisplay";

describe("soundtrack display", () => {
  it("separates a note from the credited name", () => {
    expect(creditParts("John Broomhall (opening movie)")).toEqual({ name: "John Broomhall", detail: "opening movie" });
    expect(creditParts("Duane Decker")).toEqual({ name: "Duane Decker", detail: null });
  });

  it("puts the album above its store, or the site when no store is named", () => {
    expect(linkParts({ label: "Steam: Terraria: Otherworld Soundtrack", url: "https://store.steampowered.com/app/1" }))
      .toEqual({ name: "Terraria: Otherworld Soundtrack", source: "Steam" });
    expect(linkParts({ label: "Warframe store: vinyl 2xLP", url: "https://store.warframe.com/" }))
      .toEqual({ name: "Vinyl 2xLP", source: "Warframe store" });
    expect(linkParts({ label: "Party of Your Lifetime", url: "https://www.warframe.com/x" }))
      .toEqual({ name: "Party of Your Lifetime", source: "warframe.com" });
  });
});

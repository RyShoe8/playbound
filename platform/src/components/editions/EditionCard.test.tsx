import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { EditionsSection } from "./EditionsSection";

vi.mock("@/hooks/useCompatibilityFilter", () => ({
  useCompatibilityFilter: () => ({ mode: "compatible", device: { type: "desktop" } }),
}));

const game = { slug: "example", title: "Example", features: ["Skirmish"], genres: [], platforms: ["windows"], art: ["#111", "#222"] } as unknown as Game;
const edition = (slug: string, extra: Partial<Edition> = {}) => ({
  id: slug, slug, name: `Edition ${slug}`, gameSlug: "example", shortDescription: "", description: "",
  type: "community", status: "active", visibility: "public", verificationLevel: "community_verified",
  isDefault: false, virtual: false, branding: {}, links: {}, features: [], tags: [],
  installMethod: "manual", installConfig: {}, ...extra,
}) as unknown as Edition;

it("lists one edition when the only other row is the base game", () => {
  const html = renderToStaticMarkup(<EditionsSection game={game}
    editions={[edition("official", { type: "official" }), edition("remix", { features: ["skirmish", "New maps"] })]} />);
  expect(html.match(/<article/g)).toHaveLength(1);
  expect(html).toContain("One edition of Example");
  expect(html).not.toContain("Edition official");
  // Only what the original game does not already have.
  expect(html).toContain("<li>New maps</li>");
  expect(html).not.toContain("<li>skirmish</li>");
});

it("respects an unchecked Verified field even when a tier is selected", () => {
  const html = renderToStaticMarkup(<EditionsSection game={game}
    editions={[edition("conversion", { verified: false })]} />);
  expect(html).toContain("Unverified");
  expect(html).not.toContain("Community Verified");
});

it("keeps editions for other devices in the list, so it matches the tab count", () => {
  const html = renderToStaticMarkup(<EditionsSection game={game}
    editions={[edition("mac", { platforms: ["macos"] }), edition("win")]} />);
  expect(html.match(/<article/g)).toHaveLength(2);
  expect(html.match(/Not made for this device/g)).toHaveLength(1);
  expect(html.indexOf("Edition win")).toBeLessThan(html.indexOf("Edition mac"));
});

it("shows nothing for a game with only its base release", () => {
  expect(renderToStaticMarkup(<EditionsSection game={game} editions={[edition("official", { type: "official" })]} />)).toBe("");
});

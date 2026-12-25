import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Footer } from "@/components/shell/Footer";
import { catalogFeatures } from "@/lib/catalogFeatures";
import ConnectPage from "../connect/page";
import LauncherPage from "../launcher/page";
import PulsePage, { metadata } from "./page";

vi.mock("@/lib/catalog", () => ({ listGames: async () => [] }));
vi.mock("next/cache", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/cache")>(), cacheLife: vi.fn(), cacheTag: vi.fn(),
}));
vi.mock("@/lib/catalogFeatures", () => ({ catalogFeatures: vi.fn() }));
vi.mock("@/components/LauncherHeroDownload", () => ({ LauncherHeroDownload: () => null }));

it("renders a clearly labeled example before hydration without launching anything", () => {
  const html = renderToStaticMarkup(<PulsePage />);
  expect(metadata.alternates?.canonical).toBe("/pulse");
  expect(html).toContain("Illustrative data");
  expect(html).toContain('aria-live="polite"');
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toContain("26 ms");
  expect(html).toContain("49 ms");
  expect(html).toContain("Requires TES3MP");
  expect(html).toContain("Public PlayBound rooms only");
  expect(html).toContain('href="/launcher"');
  expect(html).not.toContain("playbound://");
});

it("links from Connect and the site footer", () => {
  for (const component of [<ConnectPage key="connect" />, <Footer key="footer" />]) {
    expect(renderToStaticMarkup(component)).toContain('href="/pulse"');
  }
});

it.each([false, true])("links once from the launcher with Pulse coverage %s", async (covered) => {
  vi.mocked(catalogFeatures).mockResolvedValueOnce({
    installable: [],
    gamesWithParty: [],
    installableCount: 0,
    editionsByGame: new Map(),
    enhancements: covered ? [{
      key: "pulse",
      title: "PlayBound Pulse",
      pitch: "Free with the launcher",
      count: 1,
      examples: [{ slug: "example", title: "Example" }],
    }] : [],
  });
  const html = renderToStaticMarkup(await LauncherPage());
  expect(html.match(/href="\/pulse"/g)).toHaveLength(1);
  if (covered) expect(html).toContain('href="/games/example#playbound-enhancements"');
});

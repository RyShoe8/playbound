import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/catalog", () => ({
  listGames: async () =>
    ["published", "testing"].map((status) => ({
      slug: status,
      title: status,
      status,
      coverImage: "/games/base.png",
      art: {},
    })),
}));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: async () => true }));
vi.mock("@/lib/editionInstall", () => ({ resolveInstallAction: () => null }));
vi.mock("@/lib/editions", () => ({
  listEditionsForGames: async () =>
    new Map(
      ["published", "testing"].map((game) => [
        game,
        ["blue", "gray", "private"].map((slug) => ({
          slug,
          name: slug,
          gameSlug: game,
          visibility: slug === "private" ? "hidden" : "public",
          status: "active",
          installMethod: "manual",
          installConfig: {},
          branding: slug === "blue" ? { screenshots: ["/games/blue.webp"] } : {},
        })),
      ]),
    ),
}));

afterEach(() => vi.unstubAllEnvs());
async function entries() {
  const res = await GET(new Request("https://app.test/api/launcher/editions?stores=1"));
  expect(res.status).toBe(200);
  return (await res.json()).editions;
}

it("keeps tester entries browsable but picks only public builds of published games", async () => {
  vi.stubEnv("PLAYBOUND_WIDE_ART", "1");
  const builds = await entries();
  expect(builds).toHaveLength(6);
  expect(builds.map((e: { pickEligible: boolean }) => e.pickEligible)).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(builds[0].pickArt).toBe("https://app.test/games/blue.webp");
  expect(builds[1]).toMatchObject({ coverImage: "https://app.test/games/base.png", pickArt: null });
});

it("can pause new art references independently of eligibility", async () => {
  vi.stubEnv("PLAYBOUND_WIDE_ART", "0");
  const [blue] = await entries();
  expect(blue.pickEligible).toBe(true);
  expect(blue).not.toHaveProperty("pickArt");
});

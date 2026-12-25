import { expect, it, vi } from "vitest";
import { GET } from "./route";

const testViewer = vi.hoisted(() => vi.fn());
const directory = vi.hoisted(() => vi.fn(async () => ({ players: 21, servers: 3, rooms: [] })));
vi.mock("@/lib/requestIncludesTesting", () => ({ requestIncludesTesting: testViewer }));
vi.mock("@/lib/servers/providers/firestorm", () => ({ firestormDirectory: directory }));
vi.mock("@/lib/catalog", () => ({
  getGame: async (slug: string, options?: { includeTesting?: boolean }) => options?.includeTesting
    ? { slug, title: "Firestorm", platforms: ["Windows"], launcherInstall: { enabled: true, kind: "direct-zip" }, launchMethods: ["install","server"] } : undefined,
}));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/Party", () => ({ default: {} }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: async () => [] }));
vi.mock("@/lib/access/resolver", () => ({ gameRequiresPurchase: () => false }));
vi.mock("@/lib/playTogether/lookingToParty", () => ({}));
vi.mock("@/lib/liveActivity", () => ({ getGameLiveStats: async () => ({}) }));
vi.mock("@/lib/playTogether/party/serialize", () => ({ OPEN_PARTY_STATUSES: [] }));
vi.mock("@/lib/multiplayer/activity", () => ({}));

it("keeps the Testing server directory private and never advertises direct IP join", async () => {
  vi.stubEnv("MONGODB_URI", "");
  try {
    const req = new Request("https://playbound.club/api/multiplayer/activity?slug=firestorm");
    testViewer.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect((await GET(req)).status).toBe(404);
    expect(directory).not.toHaveBeenCalled();
    const response = await GET(req);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).activity).toMatchObject({
      serversOnline: 3, serverPlayerCount: 21, supportsParty: true, supportsDirectJoin: false,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

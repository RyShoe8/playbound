import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { session, devices, stores } = vi.hoisted(() => ({
  session: vi.fn(), devices: vi.fn(), stores: vi.fn(),
}));
vi.mock("next-auth/next", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/ImportedDeviceLibrary", () => ({ default: { find: devices } }));
vi.mock("@/lib/models/OwnedStoreLibrary", () => ({ default: { find: stores } }));

const rows = (games: object[]) => ({ select: () => ({ lean: async () => [{ games }] }) });
const ask = (q: string) => GET(new Request("https://playbound.test/api/search/library?q=" + encodeURIComponent(q)));
beforeEach(() => vi.clearAllMocks());

it("finds Dragon Age across a player's connected stores and devices without exposing private fields", async () => {
  session.mockResolvedValue({ user: { id: "alice" } });
  devices.mockReturnValue(rows([{ title: "Dragon Age: Origins", slug: "custom-steam-47810", deviceId: "personal" }]));
  stores.mockReturnValue(rows([
    { title: "Dragon Age: Origins", store: "Steam", id: "47810" },
    { title: "Dragon Age™ Inquisition", store: "Steam", id: "1222690" },
    { title: "Mass Effect", store: "Steam", id: "17460" },
  ]));
  const response = await ask("Dragon Age");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("cache-control")).toContain("private");
  expect(devices).toHaveBeenCalledWith({ userId: "alice" });
  expect(stores).toHaveBeenCalledWith({ userId: "alice", libraryOff: { $ne: true } });
  const { games } = await response.json();
  expect(games).toHaveLength(2);
  expect(games).toContainEqual({ title: "Dragon Age: Origins", slug: "custom-steam-47810", genre: "Your library" });
  expect(games).toContainEqual({ title: "Dragon Age™ Inquisition", slug: "custom-steam-1222690", genre: "Your library" });
});

it("does not read private data for partial input or guests", async () => {
  session.mockResolvedValue(null);
  await ask("dr");
  expect(session).not.toHaveBeenCalled();
  expect(await (await ask("dragon age")).json()).toEqual({ games: [] });
  expect(devices).not.toHaveBeenCalled();
  expect(stores).not.toHaveBeenCalled();
});

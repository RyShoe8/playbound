import { expect, it, vi } from "vitest";
import { refreshServerListSnapshot } from "./registry";
import { firestormDirectory } from "./providers/firestorm";
import ServerListSnapshot from "@/lib/models/ServerListSnapshot";

vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("./providers/firestorm", () => ({firestormDirectory: vi.fn()}));
vi.mock("@/lib/models/ServerListSnapshot", () => ({default:{
  updateOne: vi.fn(),
  findOne: () => ({ select: () => ({lean: async () => ({error: "Player directory unavailable"})}) }),
}}));

it("saves Firestorm totals without synthetic join addresses and preserves them on failure", async () => {
  vi.mocked(firestormDirectory).mockResolvedValueOnce({players: 28, servers: 3, rooms: []})
    .mockRejectedValueOnce(new Error("timeout"));
  const update = vi.mocked(ServerListSnapshot.updateOne);
  expect(await refreshServerListSnapshot("firestorm")).toMatchObject({ok:true});
  expect(update.mock.calls[0][1]).toMatchObject({ $set: {
    servers: [], playerCount: {players:28,servers:3}, totals: {players:28,servers:3},
  } });
  expect(await refreshServerListSnapshot("firestorm")).toMatchObject({ok:false});
  expect(update.mock.calls[1][1]).toEqual({ $set: {error:"Player directory unavailable", fetchedAt: expect.any(Date)} });
});

import { it, expect, vi } from "vitest";
import { AdPlacement } from "@/components/AdPlacement";
const mocks = vi.hoisted(() => ({
  membership: vi.fn(),
  getFriendsUserId: vi.fn(),
}));
vi.mock("./store", () => mocks);
vi.mock("@/lib/friendsAuth", () => mocks);
it("omits the entire ad placement for members and on lookup failure", async () => {
  const slot = () => AdPlacement({ children: "ad script" });
  mocks.getFriendsUserId.mockResolvedValueOnce(null).mockResolvedValue("id");
  expect(await slot()).toBe("ad script");
  mocks.membership
    .mockResolvedValueOnce({ adFree: true })
    .mockResolvedValueOnce({ adFree: false })
    .mockRejectedValueOnce(Error());
  expect(await slot()).toBeNull();
  expect(await slot()).toBe("ad script");
  expect(await slot()).toBeNull();
});

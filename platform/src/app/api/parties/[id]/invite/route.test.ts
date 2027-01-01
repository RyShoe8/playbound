import { it, expect, vi } from "vitest";
import { launchSelection } from "@/lib/playTogether/party/launchSelection";
import { POST } from "./route";
const { doc, notify, slots } = vi.hoisted(() => ({
  doc: {
    _id: "party",
    gameSlug: "second",
    members: [{ userId: "sender" }, { userId: "present" }],
    maxSize: 3,
    status: "forming",
  },
  notify: vi.fn(),
  slots: vi.fn(),
}));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => "sender" }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/Party", () => ({ default: { findById: () => ({ lean: async () => doc }) } }));
vi.mock("@/lib/playTogether/notify", () => ({ createPartyInviteNotification: notify }));
vi.mock("@/lib/playTogether/invites", () => ({
  checkInviteRecipient: async () => ({ ok: true }),
  ensurePartyInvite: async () => ({ id: "grant", expiresAt: new Date() }),
}));
vi.mock("@/lib/entitlements/pool", () => ({ getPartySlotContext: slots, capacitySource: () => ({}) }));
vi.mock("@/lib/models/User", () => ({
  default: { findById: () => ({ select: () => ({ lean: async () => ({ username: "Host" }) }) }) },
}));
vi.mock("@/lib/catalog", () => ({ getGame: async () => ({ title: "Second" }) }));
it("rejects changed or malformed game choices before sending any notification", async () => {
  for (const selection of [launchSelection({ ...doc, gameSlug: "first" }), null, 123]) {
    const req = new Request("https://playbound.club/api/parties/party/invite", {
      method: "POST",
      body: JSON.stringify({ friendIds: ["friend"], selection }),
    });
    expect((await POST(req, { params: Promise.resolve({ id: "party" }) })).status).toBe(409);
  }
  expect(notify).not.toHaveBeenCalled();
});

it("checks the group against the current roster, funded seats and game limit before inviting", async () => {
  const invite = async () =>
    POST(
      new Request("https://playbound.club/api/parties/party/invite", {
        method: "POST",
        body: JSON.stringify({
          friendIds: ["first", "present", "second", "first"],
          selection: launchSelection(doc),
        }),
      }),
      { params: Promise.resolve({ id: "party" }) },
    );
  const pool = { memberCount: 2, planSlots: 0, freeHardCap: 3, poolAvailable: 10, absoluteCap: 8 };
  slots.mockResolvedValueOnce(pool);
  expect((await invite()).status).toBe(409);
  expect(slots).toHaveBeenCalledWith(expect.objectContaining({ invitedUserIds: ["first", "second"] }));
  slots.mockResolvedValueOnce({ ...pool, multiPassSeats: 2, absoluteCap: 3 });
  expect((await invite()).status).toBe(409);
  expect(notify).not.toHaveBeenCalled();
  slots.mockResolvedValueOnce({ ...pool, multiPassSeats: 2 });
  const response = await invite();
  expect(response.status).toBe(200);
  expect((await response.json()).results.map((r: { status: number }) => r.status)).toEqual([201, 200, 201]);
  expect(notify).toHaveBeenCalledTimes(2);
});

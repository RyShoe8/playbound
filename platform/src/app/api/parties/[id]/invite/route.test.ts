import { it, expect, vi } from "vitest";
import { launchSelection } from "@/lib/playTogether/party/launchSelection";
import { POST } from "./route";
const { doc, notify } = vi.hoisted(() => ({
  doc: { _id: "party", gameSlug: "second", members: [{ userId: "sender" }], status: "forming" },
  notify: vi.fn(),
}));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => "sender" }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/Party", () => ({ default: { findById: () => ({ lean: async () => doc }) } }));
vi.mock("@/lib/playTogether/notify", () => ({ createPartyInviteNotification: notify }));
vi.mock("@/lib/playTogether/invites", () => ({
  checkInviteRecipient: async () => ({ ok: true }),
  sendPlayInvite: notify,
}));
vi.mock("@/lib/catalog", () => ({ getGame: async () => null }));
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

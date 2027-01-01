import { beforeEach, expect, it, vi } from "vitest";
import { closedInvite, canJoinParty } from "../../../public/library-owned/notificationState.mjs";
import { createPlayInviteNotification, updatePlayInviteNotice } from "./notify";

const notices = vi.hoisted(() => ({ create: vi.fn(), updateOne: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/Notification", () => ({ default: notices }));
beforeEach(() => vi.clearAllMocks());

it("uses the server deadline and extends the same recipient's notice on a room change", async () => {
  const expiresAt = new Date("2030-01-01T10:00:00Z");
  await createPlayInviteNotification({
    recipientId: "guest", senderId: "leader", senderUsername: "Alex",
    inviteId: "first", gameSlug: "demo", gameTitle: "Demo", expiresAt,
  });
  const [item] = notices.create.mock.calls[0];
  expect(item.meta.expiresAt).toBe(expiresAt.toISOString());
  expect(closedInvite(item, +expiresAt - 1)).toBe("");
  expect(closedInvite(item, +expiresAt)).toBe("Expired");
  const later = new Date(+expiresAt + 60000);
  await updatePlayInviteNotice("guest", "first", { expiresAt: later });
  expect(notices.updateOne).toHaveBeenCalledWith(
    { userId:"guest", type:"play_invite", "meta.inviteId":"first" },
    { $set: { "meta.expiresAt":later.toISOString() } },
  );
  expect(notices.create).toHaveBeenCalledTimes(1);
});
it.each(["accepted", "cancelled", "declined"] as const)("keeps a %s invitation readable without another action", async status => {
  await updatePlayInviteNotice("guest", "first", { status });
  const [filter, changes] = notices.updateOne.mock.calls[0];
  expect(filter).toEqual({userId:"guest",type:"play_invite","meta.inviteId":"first"});
  expect(closedInvite({type:filter.type,meta:{inviteStatus:changes.$set["meta.inviteStatus"]}}).toLowerCase()).toBe(status);
});
it("distinguishes invitations and matches from replies carrying the same party ID", () => {
  const meta = {partyId:"party"};
  for (const type of ["party_invite", "ltp_match_found", "ltp_party_ready"]) {
    expect(canJoinParty({type,meta})).toBe(true);
    expect(canJoinParty({type,meta:{...meta,expiresAt:"2000-01-01"}})).toBe(false);
  }
  for (const type of ["play_invite_accepted", "play_invite_declined", "party_joined"])
    expect(canJoinParty({type,meta})).toBe(false);
});

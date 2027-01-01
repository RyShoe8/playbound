// Notification history stays readable after the action stops being valid.
export function closedInvite(item, now = Date.now()) {
  if (item?.type === "play_invite" || item?.type === "party_invite") {
    const status = item.meta?.inviteStatus;
    if (status === "accepted") return "Accepted";
    if (status === "declined") return "Declined";
    if (status === "cancelled") return "Cancelled";
    if (status === "expired") return "Expired";
  }
  const deadline = item?.expiresAt || item?.meta?.expiresAt;
  return deadline && Date.parse(deadline) <= now ? "Expired" : "";
}

// A response can carry both IDs for navigation. It is never a new invitation.
export function canJoinParty(item) {
  return Boolean(item?.meta?.partyId && !closedInvite(item) &&
    (["party_invite", "ltp_match_found", "ltp_party_ready"].includes(item.type) ||
      item.meta.actions?.includes("join")));
}

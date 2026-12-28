/**
 * Forwards a person's own PlayBound notifications to them as a direct message.
 *
 * Only for people who turned it on (discordconnections.pings), and only for the
 * kinds below: someone is there to play with, something is about to start, or
 * a server they rent needs them.
 */
const TYPES = [
  "party_joined", "party_invite", "play_invite", "play_invite_accepted",
  "ltp_match_found", "ltp_party_ready",
  "event_reminder", "event_starting", "tournament_match_reminder",
  "server_alert",
];
/** Older than this, the moment has passed. */
const FRESH_MS = 10 * 60_000;
/** Discord's "Cannot send messages to this user". */
export const CANNOT_DM = 50007;

/** The day-before reminder and "picked a time" share a type with the one-hour reminder. */
export function worthPinging(notification) {
  return TYPES.includes(notification.type) && (notification.type !== "event_reminder" || notification.meta?.kind === "h1");
}

export function pingMessage(notification, siteUrl) {
  // Titles contain usernames. Shown as an embed title, they cannot mention anyone or make links.
  const href = String(notification.href || "/friends");
  return {
    embeds: [{
      color: 0x8b5cf6,
      title: String(notification.title).slice(0, 256),
      ...(notification.body ? { description: String(notification.body).slice(0, 1000) } : {}),
    }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: "Open", url: `${siteUrl}${href.startsWith("/") && !href.startsWith("//") ? href : "/friends"}` }] }],
    allowedMentions: { parse: [] },
  };
}

export async function forwardPings({ db, send, siteUrl, now = Date.now() }) {
  const connections = db.collection("discordconnections");
  const people = await connections.find({ pings: true, pingsBlockedAt: null })
    .project({ userId: 1, discordId: 1, pingsSince: 1 }).toArray();
  if (!people.length) return 0;
  const byUser = new Map(people.map((person) => [String(person.userId), person]));
  const notifications = db.collection("notifications");
  const due = await notifications.find({
    userId: { $in: people.map((person) => person.userId) },
    createdAt: { $gt: new Date(now - FRESH_MS) },
    type: { $in: TYPES }, readAt: null, discordPingedAt: null,
  }).sort({ createdAt: 1 }).limit(50).toArray();

  let sent = 0;
  for (const notification of due) {
    const person = byUser.get(String(notification.userId));
    if (!worthPinging(notification) || notification.createdAt < (person.pingsSince || 0)) continue;
    // Claimed before sending, so a crash can lose one message but never repeat it.
    const claim = await notifications.updateOne(
      { _id: notification._id, discordPingedAt: null }, { $set: { discordPingedAt: new Date(now) } });
    if (!claim.modifiedCount) continue;
    try {
      await send(person.discordId, pingMessage(notification, siteUrl));
      sent += 1;
    } catch (err) {
      if (err?.code === CANNOT_DM) await connections.updateOne({ _id: person._id }, { $set: { pingsBlockedAt: new Date(now) } });
      console.warn("[pings] message not delivered:", err?.code || err?.message || err);
    }
  }
  return sent;
}

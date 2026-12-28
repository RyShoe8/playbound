/** A game can hang without exiting: its process is alive, but nobody can play.
 * Only a room that has answered a player count since it started is judged, so a
 * slow first start or a game that never answers is left alone. */
export const FROZEN_AFTER_MS = 5 * 60_000;

export async function watchFrozenRooms(rooms, { count, onFrozen, frozenAfterMs = FROZEN_AFTER_MS, now = Date.now }) {
  const frozen = [];
  await Promise.all([...rooms.values()].map(async room => {
    if (!room.communityServerId || !room.customerOwned || room.frozenCheck) return;
    room.frozenCheck = true;
    try {
      const occupancy = await Promise.resolve().then(() => count(room)).catch(() => null);
      if (rooms.get(room.roomId) !== room) return;
      if (occupancy) {
        room.answeredAt = now();
        room.unresponsiveSince = null;
      } else if (room.answeredAt && !room.unresponsiveSince && now() - room.answeredAt >= frozenAfterMs) {
        room.unresponsiveSince = room.answeredAt;
        frozen.push(room);
      }
    } finally {
      room.frozenCheck = false;
    }
  }));
  // Several rooms falling silent together is the host or its queries, not the games.
  const answered = [...rooms.values()].filter(room => room.communityServerId && room.customerOwned && room.answeredAt);
  if (frozen.length > 1 && frozen.length * 2 > answered.length) {
    for (const room of frozen) { room.unresponsiveSince = null; room.answeredAt = null; }
    return [];
  }
  for (const room of frozen) await onFrozen(room);
  return frozen;
}

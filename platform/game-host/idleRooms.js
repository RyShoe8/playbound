/** Party rooms close after a long time without console output. Some engines print
 * nothing when a player joins, so ask for the player count before closing one. */
const RECHECK_MS = 30 * 60_000;

export async function closeIdleRooms(rooms, { limitMs, count, stop, now = Date.now }) {
  await Promise.all([...rooms.values()].map(async room => {
    if (room.communityServerId || room.idleCheck) return; // the fleet scheduler owns managed rooms
    if (now() - (room.lastActivityAt || room.createdAt) <= limitMs) return;
    room.idleCheck = true;
    try {
      // An unknown count closes the room, as it would without a query.
      const occupancy = await Promise.resolve().then(() => count(room)).catch(() => null);
      if (rooms.get(room.roomId) !== room) return;
      if (occupancy?.players > 0) room.lastActivityAt = now() - limitMs + Math.min(RECHECK_MS, limitMs);
      else stop(room);
    } finally {
      room.idleCheck = false;
    }
  }));
}

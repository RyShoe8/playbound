import { fields, playerScope, validEnd, playtimeRank } from "@/lib/gameActivity/read";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { listSharedLibraryByFriend } from "@/lib/playTogether/sharedGames";

// A one-request disclosure by the sender. Never load a pending player's profile
// or return the recipient's library to the sender. Polls only read this snapshot.
export async function makeRequestCard(sender: string, recipient: string) {
  const [libraries, plays] = await Promise.all([
    listSharedLibraryByFriend(recipient, [sender]),
    TelemetryEvent.aggregate<{ _id: string; ms: number }>([
      { $match: { ...playerScope, ...validEnd, userId: sender, "properties.gameSlug": { $type: "string" } } },
      { $group: { _id: "$properties.gameSlug", ms: { $sum: fields.duration } } },
      { $sort: { ms: -1 } },
    ]),
  ]);
  const common = libraries[sender] ?? [];
  const favorite = plays.find(p => common.some(game => game.slug === p._id));
  const percentile = favorite && await playtimeRank(favorite._id, favorite.ms);
  return {
    minutes: Math.floor(plays.reduce((sum, p) => sum + p.ms, 0) / 60000),
    sharedGames: common.map(game => game.title),
    ...(favorite && percentile ? { rank: { percentile, game: common.find(g => g.slug === favorite._id)!.title } } : {}),
  };
}

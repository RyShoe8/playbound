import { campaignTable } from "@/lib/events/campaignStore";

type Summary = { _id: string; groups: number; due: number; finished: number };
type Chapter = { _id: { game: string; index: number }; name: string; due: number; finished: number };
type Counts = {
  campaigns: Summary[];
  chapters: Chapter[];
  players: { _id: string; count: number }[];
};

// A cohort is defined by its first scheduled chapter. All chapters of those
// runs stay together, even when the group returns outside the selected dates.
export async function campaignAnalytics(from: Date | null, now: Date) {
  const table = await campaignTable();
  const today = now.toISOString();
  const [counts] = await table.aggregate<Counts>([
    { $match: {
      "runner.party": { $type: "string", $ne: "" },
      "campaign.source": { $ne: "local-demo" },
      "campaign.chapters.0.startsAt": { ...(from ? { $gte: from.toISOString() } : {}), $lte: today },
    } },
    { $project: {
      game: "$campaign.gameSlug",
      "campaign.chapters.startsAt": 1, "campaign.chapters.name": 1,
      "campaign.chapters.evidence.players.id": 1, "campaign.chapters.evidence.players.bot": 1,
      final: { $arrayElemAt: ["$campaign.chapters.startsAt", -1] },
      complete: { $eq: ["$campaign.next", { $size: "$campaign.chapters" }] },
    } },
    { $facet: {
      campaigns: [
        { $group: { _id: "$game", groups: { $sum: 1 },
          due: { $sum: { $cond: [{ $lte: ["$final", today] }, 1, 0] } },
          finished: { $sum: { $cond: ["$complete", 1, 0] } },
        } },
      ],
      chapters: [
        { $unwind: { path: "$campaign.chapters", includeArrayIndex: "index" } },
        { $group: { _id: { game: "$game", index: "$index" }, name: { $first: "$campaign.chapters.name" },
          due: { $sum: { $cond: [{ $lte: ["$campaign.chapters.startsAt", today] }, 1, 0] } },
          finished: { $sum: { $cond: ["$campaign.chapters.evidence", 1, 0] } },
        } },
        { $sort: { "_id.index": 1 } },
      ],
      players: [
        { $unwind: "$campaign.chapters" },
        { $unwind: "$campaign.chapters.evidence.players" },
        { $match: { "campaign.chapters.evidence.players.bot": { $ne: true } } },
        { $project: { scopes: ["$game", "all"], player: "$campaign.chapters.evidence.players.id" } },
        { $unwind: "$scopes" },
        { $group: { _id: { scope: "$scopes", player: "$player" } } },
        { $group: { _id: "$_id.scope", count: { $sum: 1 } } },
      ],
    } },
  ], { maxTimeMS: 5000 }).toArray();

  return {
    players: counts.players.find(p => p._id === "all")?.count ?? 0,
    campaigns: counts.campaigns.map(({ _id: slug, ...summary }) => ({
      slug, ...summary,
      players: counts.players.find(p => p._id === slug)?.count ?? 0,
      chapters: counts.chapters.filter(ch => ch._id.game === slug),
    })).sort((a, b) => b.groups - a.groups || a.slug.localeCompare(b.slug)),
  };
}

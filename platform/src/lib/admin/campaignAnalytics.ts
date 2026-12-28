import { campaignTable } from "@/lib/events/campaignStore";
import Party from "@/lib/models/Party";
import PlatformEvent from "@/lib/models/PlatformEvent";

type Summary = { _id: string; groups: number; due: number; finished: number };
type Chapter = { _id: { game: string; index: number }; name: string; due: number; finished: number };
type Counts = {
  campaigns: Summary[];
  chapters: Chapter[];
  players: { _id: string; count: number }[];
};

export type NextSteps = {
  time: number; room: number; go: number;
  /** Planned times that have passed, and how many were played within a few hours of the time. */
  times: number; played: number;
  /** Party rooms that were opened, and how many a second person came into. */
  rooms: number; joined: number;
};

/** What people pick after a mission, and whether anyone turns up. */
export async function campaignNextSteps(from: Date | null, now: Date): Promise<NextSteps> {
  const since = { ...(from ? { $gte: from } : {}), $lte: now };
  const table = await campaignTable();
  const [choices, planned, rooms] = await Promise.all([
    table.aggregate<{ _id: "time" | "room" | "go"; count: number }>([
      { $match: { choices: { $exists: true }, "campaign.source": { $ne: "local-demo" },
        "campaign.chapters.0.startsAt": { ...(from ? { $gte: from.toISOString() } : {}), $lte: now.toISOString() } } },
      { $project: { mission: { $objectToArray: "$choices" } } }, { $unwind: "$mission" },
      { $project: { pick: { $objectToArray: "$mission.v" } } }, { $unwind: "$pick" },
      { $group: { _id: "$pick.v", count: { $sum: 1 } } },
    ], { maxTimeMS: 5000 }).toArray(),
    PlatformEvent.find({ "campaign.id": { $type: "string" }, status: { $ne: "cancelled" }, startsAt: { ...(from ? { $gte: from } : {}), $lte: now } })
      .select("campaign startsAt").limit(5000).lean<{ campaign: { id: string; mission: number }; startsAt: Date }[]>(),
    Party.aggregate<{ rooms: number; joined: number }>([
      { $match: { campaign: { $exists: true }, createdAt: since } },
      { $group: { _id: null, rooms: { $sum: 1 }, joined: { $sum: { $cond: [{ $gt: [{ $size: { $setUnion: [{ $ifNull: ["$historicalMembers.userId", []] }, []] } }, 1] }, 1, 0] } } } },
    ]).option({ maxTimeMS: 5000 }),
  ]);
  const runs = planned.length ? await table.find({ _id: { $in: [...new Set(planned.map(event => event.campaign.id))] } },
    { projection: { "campaign.chapters.evidence.finishedAt": 1 } }).toArray() : [];
  const finished = new Map(runs.map(run => [run._id, run.campaign.chapters.map(chapter => chapter.evidence?.finishedAt)]));
  const count = (choice: string) => choices.find(row => row._id === choice)?.count ?? 0;
  return {
    time: count("time"), room: count("room"), go: count("go"),
    times: planned.length,
    played: planned.filter(({ campaign, startsAt }) => {
      const at = Date.parse(finished.get(campaign.id)?.[campaign.mission] ?? "") - +startsAt;
      return at > -3600_000 && at < 6 * 3600_000;
    }).length,
    rooms: rooms[0]?.rooms ?? 0, joined: rooms[0]?.joined ?? 0,
  };
}

// A cohort is defined by its first scheduled chapter. All chapters of those
// runs stay together, even when the group returns outside the selected dates.
export async function campaignAnalytics(from: Date | null, now: Date, cohortThrough = now) {
  const table = await campaignTable();
  const today = now.toISOString();
  const [counts] = await table.aggregate<Counts>([
    { $match: {
      "runner.party": { $type: "string", $ne: "" },
      "campaign.source": { $ne: "local-demo" },
      "campaign.chapters.0.startsAt": { ...(from ? { $gte: from.toISOString() } : {}), $lte: cohortThrough.toISOString() },
    } },
    { $project: {
      // Keep legacy rows keyed by game. New stories can share a game and chapter number.
      game: { $cond: [{ $regexMatch: { input: { $ifNull: ["$campaign.template.key",""] }, regex: "^coop-" } },
        "$campaign.template.key", "$campaign.gameSlug"] },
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

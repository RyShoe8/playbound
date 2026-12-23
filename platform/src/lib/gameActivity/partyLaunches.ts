import TelemetryEvent from "../models/TelemetryEvent";
import { PLAY_END_MATCH } from "../admin/gameplayEvents";
import { DAY } from "./stats";

export const validEnd = { ...PLAY_END_MATCH, "properties.durationMs": { $gt: 0, $lte: DAY } };
export const playerScope = {
  isBot: { $ne: true },
  "properties.platform": { $ne: "browser" },
  "properties.clientTimestampRejected": { $exists: false },
};

type Row = { user: string; slug: string; at: number; event: string; party?: string };
const projection = {
  _id: 0, user: "$userId", slug: "$properties.gameSlug", party: "$properties.partyId",
  event: 1, at: { $toLong: "$createdAt" },
};
// Server-side join events have no User-Agent, so historical records can have
// isBot=true. Only allow that for the join context, never for game receipts.
const join = { event: "party_join_game", "properties.origin": "server" };
// The main process records the launch after spawn or store process detection.
// Renderer starts, clicks, handoffs and incomplete sessions aren't proof.
const launched = { ...playerScope, event: "edition_launched" };
const finished = { ...playerScope, ...validEnd, event: "game_ended" };
const windowMs = 120_000;

// Older launches and browser handoffs sometimes lost the party ID. A successful
// join request is only context. Require a subsequent *actual* launch by the same
// account for the same game. Never assign a launch across conflicting rooms.
function recover(rows: Row[]) {
  const pending = new Map<string, Row[]>();
  const result: Row[] = [];
  for (const row of rows.sort((a,b) => a.at - b.at)) {
    const key = JSON.stringify([row.user, row.slug]);
    if (row.event === "party_join_game") {
      const intents = (pending.get(key) ?? []).filter(r => row.at - r.at <= windowMs);
      intents.push(row);
      pending.set(key, intents);
      continue;
    }
    const intents = pending.get(key)?.filter(r => row.at - r.at <= windowMs) ?? [];
    pending.delete(key);
    if (row.event !== "edition_launched" || row.party || !intents.length) continue;
    const party = intents[0].party;
    if (party && intents.every(r => r.party === party)) result.push({ ...row, party });
  }
  return result;
}

async function launches(match: Record<string, unknown>) {
  const events = await TelemetryEvent.aggregate<Row>([
    { $match: { ...match, $or: [launched, finished, join] } },
    { $project: projection },
  ]);
  const receipts = events.filter(e => e.event !== "party_join_game" && e.user && e.party && e.slug);
  const tagged = new Set(receipts.map(r => JSON.stringify([r.user,r.slug,r.party])));
  const missing = events.filter(e => e.event === "party_join_game" && e.user && e.party && e.slug &&
    !tagged.has(JSON.stringify([e.user,e.slug,e.party])));
  // Only inspect bounded account/time ranges where a join lacks a tagged launch.
  for (let i=0; i<missing.length; i+=100) {
    const batch = missing.slice(i,i+100);
    const history = await TelemetryEvent.aggregate<Row>([
      { $match: { $or: batch.map(r => ({
        userId: r.user, "properties.gameSlug": r.slug,
        createdAt: { $gte: new Date(r.at-windowMs), $lte: new Date(r.at+windowMs) },
      })), $and: [{ $or: [join, launched, {event:"launch_failed"}] }] } },
      { $project: projection },
    ]);
    const wanted = new Set(batch.map(r => JSON.stringify([r.user,r.slug,r.party])));
    for (const r of recover(history)) {
      if (wanted.has(JSON.stringify([r.user,r.slug,r.party]))) receipts.push(r);
    }
  }
  return receipts;
}

/** Each game needs its own evidence from both accounts, even when a party switches games. */
export async function sharedLaunches(userId: string, slug?: string) {
  const own = await launches({
    userId, "properties.gameSlug": slug ?? { $type:"string" },
    "properties.partyId": { $type:"string", $ne:"" },
  });
  if (!own.length) return [];
  const others = await launches({
    userId: { $type:"string", $ne:userId },
    "properties.gameSlug": { $in:[...new Set(own.map(e => e.slug))] },
    "properties.partyId": { $in:[...new Set(own.map(e => e.party))] },
  });
  const confirmed = new Set(others.map(e => JSON.stringify([e.slug,e.party])));
  const pairs = [];
  for (const r of own) {
    if (r.party && confirmed.delete(JSON.stringify([r.slug,r.party]))) pairs.push({slug:r.slug, party:r.party});
  }
  return pairs;
}

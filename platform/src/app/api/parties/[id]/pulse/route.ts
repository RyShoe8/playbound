import { randomUUID } from "node:crypto";
import dbConnect from "@/lib/db";
import { getFriendsUserId } from "@/lib/friendsAuth";
import Party, { type PartyDoc } from "@/lib/models/Party";
import { isValidHostMode, resolvedHostMode } from "@/lib/multiplayer/hostModes";
import { launchSelection, selectionFilter } from "@/lib/playTogether/party/launchSelection";
import { parsePublicServer } from "@/lib/playTogether/party/connect";
import {
  canRequestPulse, candidateId, parseSummary, pulseRoster, rankForParty, sameRound,
} from "@/lib/playTogether/party/pulse";
import { publishRound, readRound, readSummaries, storeSummary } from "@/lib/playTogether/party/pulseCache";
import { partyServers, partyShortlist, retryContext } from "@/lib/playTogether/party/pulseServers";

type RouteContext = { params: Promise<{ id: string }> };
const skip = () => Response.json({ ok: false });

export async function POST(req: Request, ctx: RouteContext) {
  const user = await getFriendsUserId(req);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/i.test(id) || Number(req.headers.get("content-length")) > 2048) return skip();
  try {
    const body = await req.json();
    if (!["start", "report", "finish"].includes(body?.action)) return skip();
    await dbConnect();
    const party = await Party.findOne({ _id: id, "members.userId": user }).lean<PartyDoc>();
    if (!party) return Response.json({ error: "Party membership required" }, { status: 403 });
    const leader = String(party.leaderId);
    const isLeader = user === leader;
    if (body.action === "report" ? isLeader : !isLeader) {
      return Response.json({ error: "Invalid party role" }, { status: 403 });
    }
    if (!canRequestPulse(party) || !party.members.some(m => String(m.userId) === leader && m.ready) ||
        resolvedHostMode(party.gameSlug, party.hostMode, party.hosted, party.editionSlug) !== "public" ||
        !isValidHostMode(party.gameSlug, "public", party.editionSlug)) return skip();

    if (body.action === "start") {
      const selection = launchSelection(party);
      const roster = pulseRoster(party);
      if (selection !== body.selection || JSON.stringify(roster) !== JSON.stringify(body.roster)) return skip();
      const candidates = partyShortlist(await partyServers(party) || []);
      if (!candidates.length) return skip();
      const now = Date.now();
      // A member polls every 1.5s. Leave time for that poll plus an ICMP
      // reply. Ready can prewarm the vote, but only Start Game locks it.
      const round = { id: randomUUID(), selection, roster, candidates, reportUntil: now + 2400, expires: now + 25000 };
      if (!await publishRound(id, round)) return skip();
      return Response.json({ pulse: {
        id: round.id, selection, candidates, remaining: Math.max(0, round.reportUntil - Date.now()),
      } });
    }

    if (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)) return skip();
    const round = await readRound(id, body.id);
    if (!round || !sameRound(party, round)) return skip();
    const summary = parseSummary(body.summary, round.candidates);
    if (!summary) return skip();
    if (body.action === "report") {
      if (Date.now() >= round.reportUntil || !summary.length) return skip();
      await storeSummary(id, round, user, summary);
      return Response.json({ ok: true });
    }

    if (Date.now() < round.reportUntil) return skip();
    const [votes, servers] = await Promise.all([readSummaries(id, round, leader), partyServers(party)]);
    if (!servers || Date.now() >= round.expires) return skip();
    const available = new Map(servers.map(s => [candidateId(s), s]));
    const [choice, backup] = rankForParty(round.candidates, [summary, ...votes]).filter(key => available.has(key));
    const server = parsePublicServer(available.get(choice));
    if ("error" in server) return skip();

    // Fill only an empty public target. The edition and all ready flags are
    // unchanged. The regular launch route still controls admission.
    const result = await Party.findOneAndUpdate({
      ...selectionFilter(party), status: { $in: ["forming", "ready"] },
      eventId: null, tournamentMatchId: null, "hosted.roomId": null, "hosted.roomCode": null,
      $or: [{ launchUntil: null }, { launchUntil: { $lte: new Date() } }],
      members: { $size: party.members.length, $all: party.members.map(m => ({
        $elemMatch: { userId: m.userId, joinedAt: m.joinedAt, ...(String(m.userId) === leader ? { ready: true } : {}) },
      })) },
    }, { $set: {
      hostMode: "public", lastActivity: new Date(),
      publicServer: { ...server, pulse: { choice, backup, context: retryContext(party) } },
    } }, { returnDocument: "after" });
    return result ? Response.json({ ok: true, selection: launchSelection(result.toObject()) }) : skip();
  } catch {
    // The picker remains usable without coordination or a working cache.
    return skip();
  }
}

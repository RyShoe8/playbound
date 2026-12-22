import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { Types } from "mongoose";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import { Tournament, TournamentParticipant } from "@/lib/models/Tournament";
import PlatformEvent from "@/lib/models/PlatformEvent";
import { inPreview } from "@/lib/preview";
import Party from "@/lib/models/Party";
import { matchPlayers } from "@/lib/events/matchPlayers";
import { updateMatch, generateSingleElimBracket } from "@/lib/events/bracket";
import { createTeam, joinTeam, kickFromTournament, leaveTeam } from "@/lib/events/teams";

type Ctx = { params: Promise<{ id: string }> };

async function getUserAndRole(req: Request) {
  const session = await getServerSession(authOptions);
  if (session?.user?.id) {
    return {
      userId: session.user.id,
      isAdmin: session.user.role === "admin",
    };
  }
  const launcherUser = await userFromLauncherBearer(req);
  if (launcherUser?._id) {
    return {
      userId: launcherUser._id.toString(),
      isAdmin: launcherUser.role === "admin",
    };
  }
  return null;
}

/** POST generate bracket / check-in / complete match */
export async function POST(req: Request, ctx: Ctx) {
  const { id: eventId } = await ctx.params;
  if (!Types.ObjectId.isValid(eventId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const auth = await getUserAndRole(req);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  await dbConnect();
  const event = await PlatformEvent.findById(eventId);
  if (!event || event.eventType !== "tournament") {
    return NextResponse.json({ error: "Not a tournament" }, { status: 404 });
  }
  const tournament = await Tournament.findOne({ eventId: event._id });
  if (!tournament) {
    return NextResponse.json({ error: "Tournament not set up" }, { status: 404 });
  }

  if (!auth?.userId) return NextResponse.json({error:"Sign in first."},{status:401});
  const referee=auth.isAdmin || (inPreview("party") && String(event.organizerId||event.createdBy)===auth.userId);
  if(event.status==="cancelled" || event.status==="draft")return NextResponse.json({error:"Tournament unavailable."},{status:409});
  if(tournament.bracketGeneratedAt && ["create_team","join_team","leave_team","kick"].includes(action))
    return NextResponse.json({error:"The bracket is locked."},{status:409});
  if(action==="match_party" && inPreview("party")){
    const matchId=String(body.matchId||"");
    if(!Types.ObjectId.isValid(matchId))return NextResponse.json({error:"Invalid match."},{status:400});
    const roster=await matchPlayers(eventId,matchId);
    if(!roster.includes(auth.userId))return NextResponse.json({error:"Wait for your scheduled match."},{status:403});
    const room=await Party.findOne({eventId,tournamentMatchId:matchId,status:{$ne:"ended"}}).lean();
    const active=await Party.findOne({status:{$ne:"ended"},"members.userId":auth.userId}).lean();
    if(active && String(active._id)!==String(room?._id))return NextResponse.json({error:"Leave your current party before entering the match."},{status:409});
    if(active)return NextResponse.json({roomId:String(active._id)});
    const {createParty,joinParty}=await import("@/lib/playTogether/party/membership");
    const result=room ? await joinParty(String(room._id),auth.userId) :
      await createParty({userId:auth.userId,tournamentMatchId:matchId,eventId,visibility:"event",
        gameSlug:event.gameSlug,editionSlug:event.editionSlug,maxSize:roster.length,name:event.title,wantVoice:process.env.PLAYBOUND_LOCAL_PREVIEW!=="1"});
    if("error" in result)return NextResponse.json({error:result.error},{status:result.status});
    return NextResponse.json({roomId:result.party.id});
  }
  if (action === "generate_bracket") {
    if (!referee) {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    try {
      const result = await generateSingleElimBracket(String(tournament._id));
      return NextResponse.json({ success: true, ...result });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json(
        { error: (err as Error).message },
        { status }
      );
    }
  }

  if (action === "check_in") {
    if (!auth?.userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const targetUserId = auth.isAdmin && body.userId ? String(body.userId) : auth.userId;
    const p = await TournamentParticipant.findOneAndUpdate(
      { tournamentId: tournament._id, userId: targetUserId, state:{$in:["registered","checked_in"]} },
      {
        $set: { state: "checked_in", checkedInAt: new Date() },
      },
      { returnDocument: "after" }
    );
    if (!p) {
      return NextResponse.json(
        { error: "Not registered for this tournament" },
        { status: 400 }
      );
    }
    return NextResponse.json({ success: true, state: p.state });
  }

  if (action === "create_team") {
    if (!auth?.userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    try {
      const team = await createTeam({
        tournamentId: tournament._id,
        userId: auth.userId,
        name: String(body.name || ""),
      });
      return NextResponse.json({ success: true, teamId: String(team._id) });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json({ error: (err as Error).message }, { status });
    }
  }

  if (action === "join_team") {
    if (!auth?.userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    try {
      await joinTeam({
        tournamentId: tournament._id,
        userId: auth.userId,
        teamId: String(body.teamId || ""),
        teamSize: tournament.teamSize || 1,
      });
      return NextResponse.json({ success: true });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json({ error: (err as Error).message }, { status });
    }
  }

  if (action === "leave_team") {
    if (!auth?.userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    try {
      await leaveTeam({ tournamentId: tournament._id, userId: auth.userId });
      return NextResponse.json({ success: true });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json({ error: (err as Error).message }, { status });
    }
  }

  if (action === "kick") {
    if (!auth?.isAdmin) {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    try {
      await kickFromTournament({
        tournamentId: tournament._id,
        eventId: event._id,
        userId: body.userId ? String(body.userId) : undefined,
        teamId: body.teamId ? String(body.teamId) : undefined,
      });
      return NextResponse.json({ success: true });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json({ error: (err as Error).message }, { status });
    }
  }

  if(action==="complete_match" || (inPreview("party") && ["dispute","resolve","substitute"].includes(action))){
    const id=z.string().regex(/^[a-f0-9]{24}$/i);
    const schema=z.object({matchId:id,action:z.enum(["complete_match","dispute","resolve","substitute"]),
      winnerParticipantId:id.optional(),scoreA:z.number().nullable().optional(),scoreB:z.number().nullable().optional(),
      reason:z.string().trim().max(500).optional(),previousId:id.optional(),replacementId:id.optional()});
    try {
      const parsed=schema.parse(body);
      if(parsed.action==="substitute" && await Party.exists({tournamentMatchId:parsed.matchId,status:{$ne:"ended"}}))
        return NextResponse.json({error:"Close the match room before replacing a player."},{status:409});
      await updateMatch({...parsed,tournamentId:String(tournament._id),actor:auth.userId,referee});
      return NextResponse.json({ success: true });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return NextResponse.json({ error: err.issues[0].message }, { status: 400 });
      }
      const status = (err as { status?: number }).status || 500;
      return NextResponse.json(
        { error: (err as Error).message },
        { status }
      );
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { authorizeServer } from "@/lib/dedicatedHosting/access";
import { getValheimJoinPassword } from "@/lib/gameHost/client";

const headers = { "cache-control": "private, no-store" };

export async function POST(req: Request, ctx: { params: Promise<{id:string}> }) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({error:"Sign in first."}, {status:401, headers});
  const {id} = await ctx.params;
  const auth = await authorizeServer(userId,id,"server:view");
  if ("error" in auth || auth.role !== "owner" || auth.server.gameSlug !== "valheim" ||
      auth.server.profileKey !== "valheim:base") {
    return NextResponse.json({error:"Room unavailable."}, {status:404, headers});
  }
  const password = await getValheimJoinPassword(String(auth.server._id));
  if (!password) return NextResponse.json({error:"Start the server and wait for it to come online."}, {status:409, headers});
  return NextResponse.json({password}, {headers});
}

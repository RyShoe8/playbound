import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { setReady } from "@/lib/playTogether/party";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/parties/:id/ready — toggle ready status. */
export async function POST(req: Request, ctx: RouteContext) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await ctx.params;
    const raw=await req.text();
    let body;
    try{body=raw.trim()?JSON.parse(raw):{ready:true}}
    catch{return NextResponse.json({error:"Invalid ready selection"},{status:400})}
    if(typeof body?.ready!=="boolean" || ("selection" in body && (typeof body.selection!=="string" || !/^[a-f0-9]{64}$/.test(body.selection)))) {
      return NextResponse.json({error:"Invalid ready selection"},{status:400});
    }
    const result = await setReady(id, userId, body.ready, body.selection);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ party: result.party });
  } catch (err) {
    console.error("POST /api/parties/[id]/ready failed:", err);
    return NextResponse.json(
      {
        error: "Internal Server Error",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}

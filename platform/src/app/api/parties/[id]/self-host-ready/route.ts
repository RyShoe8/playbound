import { userFromLauncherBearer } from "@/lib/library";
import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { markSelfHostReady } from "@/lib/playTogether/party";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const raw = await request.text();
  // Released launchers confirm a successful bind with an empty bearer POST.
  // Never downgrade an invalid session id or a malformed JSON body to legacy.
  const legacy = raw.length === 0;
  const userId = legacy
    ? (await userFromLauncherBearer(request))?._id?.toString()
    : await getFriendsUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  let attempt: string | undefined;
  if (!legacy) {
    try { attempt = JSON.parse(raw)?.attempt; } catch { /* invalid below */ }
    if (typeof attempt !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(attempt)) {
      return NextResponse.json({error:"Refresh the party to confirm the current game."},{status:400});
    }
  }
  const result = await markSelfHostReady(id, userId, attempt);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ party: result.party });
}

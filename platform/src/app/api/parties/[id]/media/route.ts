import { getFriendsUserId } from "@/lib/friendsAuth";
import { issueMediaTicket } from "@/lib/playTogether/media";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getFriendsUserId(request);
  if (!userId) return Response.json({ error: "Sign in to join voice." }, { status: 401, headers });
  const { id } = await params;
  const ticket = await issueMediaTicket(id, userId).catch(() => null);
  if (ticket === false)
    return Response.json({ error: "Join an active party with voice enabled." }, { status: 403, headers });
  if (!ticket)
    return Response.json(
      { error: "Voice is unavailable. Try again or use Discord." },
      { status: 503, headers },
    );
  return Response.json({ ticket }, { headers });
}

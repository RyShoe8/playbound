import { experienceRollout } from "@/lib/experienceRollout";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { groupGames } from "@/lib/friends/groupGames";

const schema = z
  .object({
    friends: z
      .array(z.string().regex(/^[0-9a-f]{24}$/))
      .min(1)
      .max(3),
  })
  .strict();
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export async function POST(request: Request) {
  if (!experienceRollout().groupGames) return reply({ error: "Group suggestions are paused." }, 503);
  const actor = await getFriendsUserId(request);
  if (!actor) return reply({ error: "Sign in to find group games." }, 401);
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Choose up to three friends." }, 400);
  await dbConnect();
  const allowed = await checkRateLimit("group-games:" + actor, { max: 15, windowMs: 60000 });
  if (!allowed.ok) return reply({ error: "Please wait a moment and try again." }, 429);
  const games = await groupGames(actor, input.data.friends);
  if (!games) return reply({ error: "Refresh your friends and try again." }, 403);
  return reply({ games });
}

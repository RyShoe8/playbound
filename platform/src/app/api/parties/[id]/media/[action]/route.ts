import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { controlCall, CallFailure } from "@/lib/playTogether/mediaSession";
import dbConnect from "@/lib/db";

const session = z.string().regex(/^[\w-]{64,256}$/);
const commands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect") }).strict(),
  z.object({ action: z.literal("share"), session, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("leave"), session }).strict(),
]);

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string; action: string }> }) {
  const { id: room, action } = await ctx.params;
  const origin = req.headers.get("origin");
  const desktop =
    !origin && req.headers.get("authorization")?.startsWith("Bearer ") && !req.headers.has("cookie");
  if (!desktop && origin !== new URL(req.url).origin) return reply({ error: "Invalid origin." }, 403);
  if (!/^[a-f0-9]{24}$/.test(room) || req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply({ error: "Invalid request." }, 400);
  const input = await req.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input) || "action" in input)
    return reply({ error: "Invalid request." }, 400);
  const command = commands.safeParse({ ...input, action });
  if (!command.success) return reply({ error: "Invalid request." }, 400);
  const subject = await getFriendsUserId(req);
  if (!subject) return reply({ error: "Sign in to join voice." }, 401);
  try {
    if (command.data.action === "connect" || (command.data.action === "share" && command.data.enabled)) {
      await dbConnect();
      const limit = await checkRateLimit("party-call:" + subject, { max: 30, windowMs: 60000 });
      if (!limit.ok) return reply({ error: "Please wait before trying again." }, 429);
    }
    return reply(await controlCall({ room, subject }, command.data));
  } catch (error) {
    if (error instanceof CallFailure) return reply({ error: error.message }, error.status);
    return reply({ error: "Voice is unavailable. Try again soon." }, 503);
  }
}

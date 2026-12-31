import { experienceRollout } from "@/lib/experienceRollout";
import { playPreferencesSchema } from "@/lib/friends/playPreferences";
import { after, NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { availabilitySchema } from "@/lib/friends/availabilitySchema";
import { availabilityForFriends } from "@/lib/friends/availabilityService";
import { keepDiscordNameChoice } from "@/lib/friends/discordName";
import PlayAvailability from "@/lib/models/PlayAvailability";
import User from "@/lib/models/User";
import dbConnect from "@/lib/db";
import { revalidateMultiplayerActivity } from "@/lib/multiplayer/activity";
const headers = { "Cache-Control": "private, no-store" };
export const maxDuration = 60;
function matchAfterSave() {
  after(async () => {
    try {
      const { sweepAndMatchLookingUsers } = await import("@/lib/playTogether/ltpMatch");
      await sweepAndMatchLookingUsers();
    } catch (error) {
      console.error("[play-together] availability matching failed; the scheduled sweep will retry", error);
    }
  });
}
export async function GET(req: Request) {
  const id = await getFriendsUserId(req);
  if (!id) return NextResponse.json({ error: "Sign in required" }, { status: 401, headers });
  const snapshot = await availabilityForFriends(id);
  const rollout = experienceRollout();
  return NextResponse.json({ ...snapshot, groupGamesEnabled: rollout.groupGames, partyPlansEnabled: rollout.plans }, { headers });
}
export async function PUT(req: Request) {
  const id = await getFriendsUserId(req);
  if (!id) return NextResponse.json({ error: "Sign in required" }, { status: 401, headers });
  const parsed = availabilitySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400, headers });
  await dbConnect();
  const { showNameOnDiscord, ...saved } = parsed.data;
  // The name choice lives in privacy settings now. Unticking an older launcher's box still counts.
  if (saved.publishLooking && showNameOnDiscord === false) await User.updateOne({ _id: id }, { $set: { "preferences.showNameOnDiscord": false } });
  await keepDiscordNameChoice(id, await PlayAvailability.findOne({ userId: id }).select("publishLooking showNameOnDiscord").lean<{ publishLooking?: boolean; showNameOnDiscord?: boolean }>());
  await PlayAvailability.updateOne({ userId: id }, { $set: saved, $unset: { showNameOnDiscord: 1 } }, { upsert: true, runValidators: true });
  revalidateMultiplayerActivity();
  matchAfterSave();
  return NextResponse.json({ success: true, availability: parsed.data }, { headers });
}

export async function PATCH(req: Request) {
  const id = await getFriendsUserId(req);
  if (!id) return NextResponse.json({ error: "Sign in required" }, { status: 401, headers });
  const payload = await req.json().catch(() => null);
  if (payload && "window" in Object(payload)) {
    const result = availabilitySchema.safeParse({ timezone: payload.timezone, weekly: [], window: payload.window });
    if (!result.success) return NextResponse.json({ error: result.error.issues[0].message }, { status: 400, headers });
    await dbConnect();
    await PlayAvailability.updateOne({ userId: id }, {
      $set: { window: result.data.window, ...(result.data.window ? {pausedUntil:null} : {}) }, $setOnInsert: { timezone: result.data.timezone },
    }, { upsert: true, runValidators: true });
    revalidateMultiplayerActivity();
    matchAfterSave();
    return NextResponse.json({ window: result.data.window }, { headers });
  }
  const result = playPreferencesSchema.safeParse(payload);
  if (!result.success) return NextResponse.json({ error: result.error.issues[0].message }, { status: 400, headers });
  await dbConnect();
  await PlayAvailability.updateOne({ userId: id }, { $set: { preferences: result.data }, $setOnInsert: { timezone: "UTC" } }, { upsert: true });
  matchAfterSave();
  return NextResponse.json({ preferences: result.data }, { headers });
}

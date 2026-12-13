import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { userFromLauncherBearer } from "@/lib/library";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";

const snapshot = z.object({
  platform: z.enum(["win32","darwin","linux"]),
  deviceId: z.string().uuid(),
  mods: z.array(z.object({
    slug: z.string().regex(/^external-(?:workshop-[1-9]\d{0,19}|local-[a-f0-9]{32})$/),
    title: z.string().trim().min(1).max(256), baseGameSlug: z.string().regex(/^[a-z0-9_-]+$/i).max(160),
  }).strict()).max(20000).optional(),
  games: z.array(z.object({
    slug: z.string().regex(/^custom-[a-z0-9_-]+$/i).max(160),
    matchable: z.boolean().optional(),
    title: z.string().trim().min(1).max(256),
  }).strict()).max(10000),
}).strict();

export async function POST(req: Request) {
  const user = await userFromLauncherBearer(req);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const parsed = snapshot.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid device library" }, { status: 400 });
  const { deviceId, platform, games, mods } = parsed.data;
  const uniqueGames = [...new Map(games.map(game => [game.slug, game])).values()].sort((a,b) => a.slug.localeCompare(b.slug));
  const key = { userId: user._id, deviceId };
  const digest = createHash("sha256").update(JSON.stringify([platform,uniqueGames,mods])).digest("hex");
  await dbConnect();
  const previous = await ImportedDeviceLibrary.findOne(key).select("digest").lean<{ digest: string }>();
  if (previous?.digest !== digest && (previous || uniqueGames.length || mods?.length)) {
    const update = { $set: { games: uniqueGames, ...(mods && { mods }), platform, digest } };
    try {
      await ImportedDeviceLibrary.updateOne(key, update, { upsert: true });
    } catch (error) {
      if ((error as {code?:number}).code !== 11000) throw error;
      await ImportedDeviceLibrary.updateOne(key, update);
    }
  }
  return NextResponse.json({ count: uniqueGames.length });
}

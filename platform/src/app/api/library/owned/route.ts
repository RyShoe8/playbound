import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { ownedSources, profileSettings, STEAM_SYNC_INTERVAL } from "@/lib/library/ownedSources";
import { importSteamProfile, steamIdentity, SteamProfileHidden } from "@/lib/gameActivity/steamProfile";
import { checkRateLimit } from "@/lib/discussion/rateLimit";

// Keep only stable public store artwork. Local paths, signed links and user-provided hosts are discarded.
function publicCover(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash) return undefined;
    const storeHosts = ["cmsassets.rgpub.io", "media.contentapi.ea.com", "media-rockstargames-com.akamaized.net", "staticctf.akamaized.net", "blz-contentstack-images.akamaized.net", "hb.imgix.net", "m.gjcdn.net"];
    if (!storeHosts.includes(u.hostname) && !/^(?:images\.gog\.com|images(?:-[1-4])?\.gog-statics\.com|(?:cdn\d*|store)\.epicgames\.com|cdn\d*\.unrealengine\.com|(?:shared|cdn)\.(?:cloudflare|akamai)\.steamstatic\.com|images-na\.ssl-images-amazon\.com|m\.media-amazon\.com|store-images\.s-microsoft\.com|assets\.xboxservices\.com|img\.itch\.zone)$/i.test(u.hostname)) return undefined;
    return u.href;
  } catch { return undefined; }
}
const game = z.object({
  store: z.string().trim().min(1).max(80),
  id: z.string().trim().min(1).max(180),
  title: z.string().trim().min(1).max(256),
  coverUrl: z.preprocess(publicCover, z.string().optional()),
  playniteId: z.string().uuid().optional(),
}).strict();
const file = z.object({
  source: z.enum(["playnite", "galaxy", "heroic-gog", "heroic-epic", "heroic-amazon", "file"]),
  games: z.array(game).min(1).max(10000),
}).strict();
const steam = z.object({ steamId: z.string().trim().max(256).refine(value => !!steamIdentity(value)) }).strict();
async function account(req: Request) {
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return (await userFromLauncherBearer(req))?._id;
  return (await getServerSession(authOptions))?.user?.id;
}
const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
export async function GET(req: Request) {
  const userId = await account(req);
  if (!userId) return failure("Sign in to manage your owned games.", 401);
  await dbConnect();
  const result = await ownedSources(String(userId));
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(req: Request) {
  const userId = await account(req);
  if (!userId) return failure("Sign in to import your library.", 401);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return failure("Expected JSON.", 415);
  if (Number(req.headers.get("content-length")) > 4000000) return failure("Library exceeds 4 MB.", 413);
  await dbConnect();
  const limit = await checkRateLimit("owned-library:" + userId, { max: 20, windowMs: 3600000 });
  if (!limit.ok) return failure("Too many imports. Please try again later.", 429);
  const input = await req.json().catch(() => null);
  const remove = z.object({ remove: z.enum(["steam-profile", "steam", "playnite", "galaxy", "heroic-gog", "heroic-epic", "heroic-amazon", "file"]) }).strict().safeParse(input);
  if (remove.success) {
    if (remove.data.remove === "steam-profile") {
      await (await profileSettings()).updateOne({ _id: String(userId), "steam.steamId": { $exists: true } },
        { $unset: { steamLibrary: "", steamSyncAfter: "", steamSyncIssue: "" }, $set: { steamLibraryHidden: true } });
    } else {
      await OwnedStoreLibrary.deleteOne({ userId, source: remove.data.remove });
    }
    return NextResponse.json({ removed: true });
  }
  const lookup = steam.safeParse(input);
  let source: string;
  let steamId: string | undefined;
  let games: z.infer<typeof game>[];
  if (lookup.success) {
    const key = process.env.STEAM_WEB_API_KEY;
    if (!key) return failure("Steam import is unavailable on this server. You can import a library file.", 503);
    try {
      const result = await importSteamProfile(lookup.data.steamId, key);
      steamId = result.steam.steamId;
      games = result.games;
      source = "steam";
    } catch (error) {
      return error instanceof SteamProfileHidden
        ? failure("Steam returned no visible games. Check your profile and game-details privacy.", 422)
        : failure("Steam could not return the library. Try again later.", 502);
    }
  } else {
    const parsed = file.safeParse(input);
    if (!parsed.success) return failure("Invalid library file. Each game needs a store, ID and title.", 400);
    ({ source, games } = parsed.data);
  }
  if (!games.length || games.length > 10000) return failure("A library import supports 1–10,000 games.", 422);
  games = [...new Map(games.map(row => [JSON.stringify([row.store.toLowerCase(), row.id]), row])).values()];
  const scope = { userId, source };
  const fields = steamId ? { games, steamId, syncAfter: Date.now() + STEAM_SYNC_INTERVAL, syncIssue: false } : { games };
  try { await OwnedStoreLibrary.updateOne(scope, { $set: fields }, { upsert: true }); }
  catch (err) {
    if ((err as {code?: number}).code !== 11000) throw err;
    await OwnedStoreLibrary.updateOne(scope, { $set: fields });
  }
  return NextResponse.json({ count: games.length });
}

import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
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
const steam = z.object({ steamId: z.string().regex(/^7656119\d{10}$/) }).strict();
async function account(req: Request) {
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return (await userFromLauncherBearer(req))?._id;
  return (await getServerSession(authOptions))?.user?.id;
}
const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
export async function GET(req: Request) {
  const userId = await account(req);
  if (!userId) return failure("Sign in to manage your owned games.", 401);
  await dbConnect();
  const libraries = await OwnedStoreLibrary.find({ userId }).select("source games updatedAt -_id").lean();
  return NextResponse.json({ libraries }, { headers: { "Cache-Control": "private, no-store" } });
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
  const remove = z.object({ remove: z.enum(["steam", "playnite", "galaxy", "heroic-gog", "heroic-epic", "heroic-amazon", "file"]) }).strict().safeParse(input);
  if (remove.success) {
    await OwnedStoreLibrary.deleteOne({ userId, source: remove.data.remove });
    return NextResponse.json({ removed: true });
  }
  const lookup = steam.safeParse(input);
  let source: string;
  let games: z.infer<typeof game>[];
  if (lookup.success) {
    const key = process.env.STEAM_WEB_API_KEY;
    if (!key) return failure("Steam import is unavailable on this server. You can import a library file.", 503);
    const url = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
    url.search = new URLSearchParams({ key, steamid: lookup.data.steamId, include_appinfo: "1", include_played_free_games: "0" }).toString();
    const result = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!result?.ok) return failure("Steam could not return the library. Try again later.", 502);
    const data = (await result.json())?.response;
    if (!Array.isArray(data?.games) || !data.games.length) return failure("Steam returned no visible games. Check the SteamID and game-details privacy.", 422);
    games = data.games.filter((item: {appid: number; name: string}) => Number.isSafeInteger(item.appid) && item.appid > 0 && typeof item.name === "string" && item.name.trim()).map((item: {appid: number; name: string}) => ({ store: "Steam", id: String(item.appid), title: item.name.trim().slice(0,256) }));
    source = "steam";
  } else {
    const parsed = file.safeParse(input);
    if (!parsed.success) return failure("Invalid library file. Each game needs a store, ID and title.", 400);
    ({ source, games } = parsed.data);
  }
  if (!games.length || games.length > 10000) return failure("A library import supports 1–10,000 games.", 422);
  games = [...new Map(games.map(row => [JSON.stringify([row.store.toLowerCase(), row.id]), row])).values()];
  const scope = { userId, source };
  try { await OwnedStoreLibrary.updateOne(scope, { $set: { games } }, { upsert: true }); }
  catch (err) {
    if ((err as {code?: number}).code !== 11000) throw err;
    await OwnedStoreLibrary.updateOne(scope, { $set: { games } });
  }
  return NextResponse.json({ count: games.length });
}

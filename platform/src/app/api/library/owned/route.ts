import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import { platformGame, platformProgress } from "@/lib/gameActivity/platformAchievements";
import { ownedStoreKey } from "@/lib/ownedStoreGames";
import dbConnect from "@/lib/db";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { createHash } from "node:crypto";
import { accountSource, ownedSources, linkSteam, changeConnection, storeRows } from "@/lib/library/ownedSources";
import { steamIdentity, SteamProfileHidden } from "@/lib/gameActivity/steamProfile";
import { sameSiteChange,readLimited } from "@/lib/profileUpload";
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
  epicArtifact: z.string().regex(/^[\w-][\w.-]{0,127}:[\w-][\w.-]{0,127}:[\w-][\w.-]{0,127}$/).optional(),
}).strict();
// Lists read from a signed-in account carry a hash of its ID, so two accounts never overwrite each other.
const ACCOUNT_SOURCES = ["galaxy", "steam-account", "gog-account"] as const;
// These stores don't say whose list it is, so a new import replaces the last one from that store.
const STORE_SOURCES = ["epic-account", "ea-account", "battlenet-account", "amazon-account", "humble-account", "itch-account", "playstation-account"] as const;
const file = z.object({
  source: z.enum(["playnite", "legendary", "epic-reviewed", "heroic-gog", "heroic-epic", "heroic-amazon", "file", ...ACCOUNT_SOURCES, ...STORE_SOURCES]),
  accountRef:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  auto:z.literal(true).optional(),
  progress:z.array(platformGame).min(1).max(10000).optional(),
  sync:z.object({id:z.string().regex(/^[a-f0-9]{24}$/),revision:z.number().int().nonnegative()}).strict().optional(),
  games: z.array(game).min(1).max(10000),
}).strict();
const steam = z.object({ steamId: z.string().trim().max(256).refine(value => !!steamIdentity(value)) }).strict();
async function account(req: Request) {
  if (req.headers.get("authorization")?.startsWith("Bearer ")) return (await userFromLauncherBearer(req,{launcherOnly:true}))?._id;
  return (await getServerSession(authOptions))?.user?.id;
}
const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
export async function GET(req: Request) {
  const userId = await account(req);
  if (!userId) return failure("Sign in to manage your owned games.", 401);
  await dbConnect();
  if(new URL(req.url).searchParams.get("sync")==="1"){
    const token=req.headers.get("authorization");
    if(!token?.startsWith("Bearer "))return failure("Open the launcher to sync.",403);
    const syncDevice=createHash("sha256").update(token).digest("hex");
    const rows=await OwnedStoreLibrary.find({userId,syncDevice,libraryOff:{$ne:true},label:"galaxy",
      snapshotAt:{$lt:new Date(Date.now()-6*3600000)}}).select("accountRef revision achievements").lean<{_id:unknown;accountRef:string;revision:number;achievements?:boolean}[]>();
    return NextResponse.json({sources:rows.map(r=>({id:String(r._id),revision:r.revision,accountRef:r.accountRef,achievements:!!r.achievements}))},{headers:{"Cache-Control":"private, no-store"}});
  }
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
  if(!sameSiteChange(req))return failure("Invalid origin.",403);
  const raw=await readLimited(req,4_000_000);
  if(!raw)return failure("Library exceeds 4 MB.",413);
  let input;
  try{input=JSON.parse(raw.toString("utf8"));}catch{return failure("Invalid library.",400);}
  const remove = z.object({ remove: z.enum(["steam-profile", "steam", "playnite", "galaxy", "heroic-gog", "heroic-epic", "heroic-amazon", "file"]) }).strict().safeParse(input);
  if (remove.success) {
    const action=remove.data.remove;
    const matches=(await storeRows(String(userId))).filter(r=>(r.label||r.source)===action);
    if(matches.length>1)return failure("Choose a specific account in Connected accounts.",409);
    const [row]=matches;
    if(row)await changeConnection(String(userId),String(row._id),row.revision??0,action==="steam-profile"?"library":"disconnect",false);
    return NextResponse.json({ removed:true });
  }
  const lookup=steam.safeParse(input);
  if(lookup.success){
    try{
      const saved=await linkSteam(String(userId),lookup.data.steamId);
      return saved?NextResponse.json({count:saved.games}):failure("Steam refresh in progress.",409);
    }catch(error){
      return error instanceof SteamProfileHidden?failure("Steam returned no visible games. Check Game details privacy.",422)
        :failure("Steam could not return the library. Try again later.",502);
    }
  }
  const parsed=file.safeParse(input);
  if(!parsed.success)return failure("Invalid library file. Each game needs a store, ID and title.",400);
  const {source:label,accountRef,auto,sync}=parsed.data;
  if(accountRef && !ACCOUNT_SOURCES.some(known=>known===label))return failure("Invalid account reference.",400);
  const token=req.headers.get("authorization");
  if((auto||sync)&&(!token?.startsWith("Bearer ")||!accountRef||label!=="galaxy"))return failure("Connect from your launcher.",403);
  const syncDevice=token?createHash("sha256").update(token).digest("hex"):undefined;
  const source=accountRef?accountSource(label,accountRef):label;
  let games=parsed.data.games;
  if (!games.length || games.length > 10000) return failure("A library import supports 1–10,000 games.", 422);
  games = [...new Map(games.map(row => [JSON.stringify([ownedStoreKey(row.store), row.id]), row])).values()];
  const progress=parsed.data.progress?platformProgress(parsed.data.progress):null;
  if(parsed.data.progress){
    const products=new Map(games.filter(g=>ownedStoreKey(g.store)==="gog").map(g=>["gog:"+g.id,g.title]));
    if(!accountRef||!progress||progress.games.some(g=>g.store!=="GOG"||products.get(g.id)!==g.title))
      return failure("GOG progress must match this Galaxy library.",400);
  }
  const awards=progress?{progress:progress.games,progressSummary:progress.summary,achievements:true}:{};
  const scope = { userId, source };
  if(sync){
    const saved=await OwnedStoreLibrary.updateOne({...scope,_id:sync.id,syncDevice,revision:sync.revision,libraryOff:{$ne:true},...(progress?{achievements:true}:{})},
      {$set:{...awards,games,snapshotAt:new Date(),syncIssue:false},$inc:{revision:1}});
    return saved.matchedCount?NextResponse.json({count:games.length}):failure("This sync is no longer authorized.",409);
  }
  const fields = {games,label,accountRef,libraryOff:false,snapshotAt:new Date(),...awards,...(auto?{syncDevice}:{})};
  // Re-enrolling a PC for library sync must not carry over permission to read
  // achievements from a previous PC. Background refreshes above retain it.
  const unset={...(!auto?{syncDevice:""}:{}),...(accountRef&&!progress?{achievements:"",progress:"",progressSummary:""}:{})};
  const updates={$set:fields,$inc:{revision:1},...(Object.keys(unset).length?{$unset:unset}:{})};
  try { await OwnedStoreLibrary.updateOne(scope,updates,{upsert:true}); }
  catch (err) {
    if ((err as {code?: number}).code !== 11000) throw err;
    await OwnedStoreLibrary.updateOne(scope,updates);
  }
  return NextResponse.json({ count: games.length });
}

import {mayPlay,privatePackage} from "@/lib/multiPass/access";
import {getFriendsUserId} from "@/lib/friendsAuth";
import { NextResponse } from "next/server";
import { getGame } from "@/lib/catalog";
import { directGameDownload } from "@/lib/directGameDownload";
import { directPurchaseRequired } from "@/lib/access/resolver";
import { manualDownloadSource } from "@/lib/mirrors/manualDownloadSource";
import type { LauncherOs } from "@/lib/launcherDownload";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game || (!game.multiPassExclusive && directPurchaseRequired(game.access))) {
    return NextResponse.json({ error: "Free game not found" }, { status: 404 });
  }
  const requestedOs = new URL(req.url).searchParams.get("os");
  const os: LauncherOs = requestedOs === "macos" || requestedOs === "linux" ? requestedOs : "windows";
  if(game.multiPassExclusive && !await mayPlay(await getFriendsUserId(req),game.slug))
    return NextResponse.json({error:"This game requires Multi Pass or ownership."},{status:403,headers:{"Cache-Control":"private, no-store"}});
  if(game.multiPassExclusive){
    const url=await privatePackage(game.slug,"base",os==="macos"?"darwin":os==="linux"?"linux":"win32");
    return NextResponse.json(url?{direct:true,url,sourceType:null}:{error:"Package unavailable"},{status:url?200:503,headers:{"Cache-Control":"private, no-store"}});
  }
  const result = await directGameDownload(game.launcherInstall, os, game.website);
  return NextResponse.json({
    ...result,
    sourceType: result.direct ? manualDownloadSource(result.url, process.env.R2_CUSTOM_DOMAIN) : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

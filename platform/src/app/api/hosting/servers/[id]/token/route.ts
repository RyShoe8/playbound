import { NextResponse } from "next/server";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { replaceRentalToken } from "@/lib/dedicatedHosting/servers";

export async function POST(req: Request, ctx: { params: Promise<{id:string}> }) {
  const userId = await getFriendsUserId(req);
  if (!userId) return NextResponse.json({error:"Unauthorized"}, {status:401});
  if (!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415});
  const body = await req.json().catch(() => null);
  const result = await replaceRentalToken(userId,(await ctx.params).id,body?.token);
  return NextResponse.json(result, {status:result.status, headers:{"Cache-Control":"no-store"}});
}

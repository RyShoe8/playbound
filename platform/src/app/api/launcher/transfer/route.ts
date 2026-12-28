import { NextResponse } from "next/server";
import { inPreview } from "@/lib/preview";
import { canAccessTesting } from "@/lib/requestIncludesTesting";
import dbConnect from "@/lib/db";
import { getPresenceViewer } from "@/lib/presenceAuth";
import { getGame } from "@/lib/catalog";
import { getEditionBySlug } from "@/lib/editions";
import { userFromLauncherBearer } from "@/lib/library";
import { advanceTransfer, browserRequest, deviceRequest, partyTarget, queueTransfer, receivers, transferStatus } from "@/lib/devices/transfer";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!inPreview("navigation")) return new Response(null, {status:404});
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return reply({error:"Expected a JSON request."},415);
  const raw = await request.json().catch(() => null);
  const sending = raw?.action === "devices" || raw?.action === "send" || raw?.action === "cancel";
  const authorized = request.headers.has("authorization");
  if (authorized && !sending) {
    const owner = await userFromLauncherBearer(request);
    if (!owner) return reply({error:"Sign in to PlayBound on this PC."},401);
    const input = deviceRequest.safeParse(raw);
    if (!input.success) return reply({error:"Invalid device request."},400);
    const result = await advanceTransfer(String(owner._id), input.data);
    return result ? reply(result) : reply({error:"This request expired or the party changed."},409);
  }

  if (request.headers.get("sec-fetch-site") === "cross-site") return reply({error:"Use PlayBound to send this."},403);
  const owner = authorized ? await userFromLauncherBearer(request,{launcherOnly:true}) : null;
  const viewer = authorized ? owner && {id:String(owner._id),includeTesting:canAccessTesting(owner)} : await getPresenceViewer();
  if (!viewer) return reply({error:"Sign in to send to your PC."},401);
  const input = browserRequest.safeParse(raw);
  if (!input.success) return reply({error:"Invalid destination."},400);
  const data = input.data;
  await dbConnect();
  if (data.action === "devices") return reply({devices:await receivers(viewer.id,new Date(),
    authorized ? request.headers.get("x-playbound-sender") || undefined : undefined)});
  if (data.action !== "send") return reply(await transferStatus(viewer.id,data.device,data.id,data.action === "cancel"));

  const target = data.target;
  if (authorized && (!("intent" in target) || target.intent !== "install")) return reply({error:"Select a game to install."},400);
  let title: string;
  if ("eventId" in target) {
    const result = await queueTransfer(viewer.id,data.device,target,"");
    return result ? reply(result,201) : reply({error:"Check the latest plan and choose an available, compatible PC."},409);
  }
  if ("partyId" in target) {
    const party = await partyTarget(viewer.id, target);
    if (!party) return reply({error:"The party changed. Review it and try again."},409);
    title = party;
  } else {
    const game = await getGame(target.gameSlug,{includeTesting:viewer.includeTesting});
    if (!game) return reply({error:"This game is unavailable."},404);
    title = game.title;
    if (target.editionSlug) {
      const edition = await getEditionBySlug(game,target.editionSlug,{includeHidden:viewer.includeTesting});
      if (!edition) return reply({error:"This edition is unavailable."},404);
      title += " · " + edition.name;
    }
  }
  const result = await queueTransfer(viewer.id,data.device,target,title);
  return result ? reply(result,201) : reply({error:"This PC went offline or has a pending request. Check the launcher and retry."},409);
}

import { NextResponse } from "next/server";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { availableCwrContent, CWR_GAME } from "@/lib/multiplayer/armaCwrContent";
export async function GET(req: Request, { params }: { params: Promise<{slug:string}> }) {
  const { slug } = await params;
  if (slug !== CWR_GAME) return NextResponse.json({ options: [] });
  const options = await availableCwrContent(await requestIncludesTesting(req));
  return NextResponse.json({ options }, { headers: { "Cache-Control": "private, no-store" } });
}

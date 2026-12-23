import { cronAuthorized } from "@/lib/cronAuth";
import dbConnect from "@/lib/db";
import { processDeletion } from "@/lib/account/erase";

export const maxDuration = 60;

export async function GET(req:Request) {
  if (!cronAuthorized(req)) return Response.json({error:"Unauthorized"},{status:401});
  try {
    await dbConnect();
    return Response.json({removed:await processDeletion()});
  } catch {
    console.error("[account-cleanup] Deletion pending. Check storage, hosting and campaign availability.");
    return Response.json({error:"Deletion will retry."},{status:500});
  }
}

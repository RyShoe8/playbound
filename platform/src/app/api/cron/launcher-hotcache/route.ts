import { cronAuthorized } from "@/lib/cronAuth";
import dbConnect from "@/lib/db";
import { publishDesktopLauncher } from "@/lib/mirrors/publishDesktopLauncher";

export const maxDuration = 300;
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return Response.json({error:"Unauthorized"}, {status:401});
  await dbConnect();
  const result: Record<string,string> = {};
  let status = 200;
  // Bound peak memory to one installer at a time.
  for (const platform of ["windows", "macos", "linux"] as const) {
    try { result[platform] = await publishDesktopLauncher(platform); }
    catch (err) { result[platform] = err instanceof Error ? err.message : "Promotion failed"; status = 502; }
  }
  return Response.json(result, {status});
}

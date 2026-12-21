import { cronAuthorized } from "@/lib/cronAuth";
import { reconcilePasses } from "@/lib/multiPass/billing";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!cronAuthorized(req))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const result = await reconcilePasses();
  return Response.json(result, { status: result.failed ? 503 : 200 });
}

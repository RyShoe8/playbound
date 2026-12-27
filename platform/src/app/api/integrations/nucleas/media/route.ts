import { mediaCallbackAuthorized, validateMembers } from "@/lib/playTogether/media";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (!mediaCallbackAuthorized(request)) return new Response(null, { status: 401, headers });
  const data = await request.json().catch(() => null);
  const allowed = await validateMembers(data?.members);
  if (!allowed) return new Response(null, { status: 400, headers });
  return Response.json({ allowed }, { headers });
}

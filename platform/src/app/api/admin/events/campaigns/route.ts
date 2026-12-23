import { z } from "zod";
import { requireAdminSession } from "@/lib/requireAdmin";
import { setCampaignActive } from "@/lib/events/campaignAvailability.server";
import { missions } from "../../../../../../public/library-owned/campaignSamples.mjs";

const setting = z.object({
  key: z.string().refine(key => missions.some(m => m.key === key)),
  active: z.boolean(),
}).strict();

export async function PATCH(request: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ error: "JSON required" }, { status: 415 });
  }
  const input = setting.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Invalid campaign setting" }, { status: 400 });
  await setCampaignActive(input.data.key, input.data.active, session!.user.id);
  return Response.json(input.data);
}

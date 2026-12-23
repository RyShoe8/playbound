import { billingLive, forgeEnrollment, orbitEnrollment } from "@/lib/selfHosted/availability";
import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import {
  softwareCheckoutEnabled,
  softwareBillingEnabled,
  softwarePortal,
  refreshSoftware,
  softwareCheckout,
  billingSummary,
  changeRenewal,
  abandonCheckout,
} from "@/lib/selfHosted/billing";
const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("refresh") }).strict(),
  z.object({ op: z.literal("discardChange") }).strict(),
  z.object({ op: z.literal("payment") }).strict(),
  z
    .object({
      op: z.literal("change"),
      machines: z.union([z.literal(1), z.literal(3), z.literal(10)]),
      period: z.enum(["month", "year"]),
    })
    .strict(),
  z.object({ op: z.literal("status") }).strict(),
  z
    .object({
      op: z.literal("checkout"),
      licenseProduct: z.enum(["forge", "orbit"]).optional(),
      machines: z.union([z.literal(1), z.literal(3), z.literal(10)]),
      period: z.enum(["month", "year"]),
    })
    .strict(),
  z.object({ op: z.literal("renewal"), cancel: z.boolean() }).strict(),
  z.object({ op: z.literal("abandon") }).strict(),
]);
export async function POST(req: Request) {
  if (!await softwareBillingEnabled()) return new Response(null, { status: 404 });
  const origin = new URL(req.url).origin;
  if (req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  const owner = await getFriendsUserId(req);
  if (!owner)
    return Response.json(
      { error: "Sign in to review your license." },
      { status: 401 },
    );
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid software request." },
      { status: 400 },
    );
  const body = parsed.data;
  try {
    const data =
      body.op === "change"
        ? await softwarePortal(owner, origin, body)
        : body.op === "payment"
          ? await softwarePortal(owner, origin)
          : body.op === "refresh" || body.op === "discardChange"
            ? await refreshSoftware(owner, body.op === "discardChange")
            : body.op === "status"
              ? await billingSummary(owner)
              : body.op === "abandon"
                ? await abandonCheckout(owner)
                : body.op === "renewal"
                  ? await changeRenewal(owner, body.cancel)
                  : await softwareCheckout(
                      owner,
                      body.machines,
                      body.period,
                      origin,
                      body.licenseProduct,
                    );
    return Response.json(
      { ...data, live: billingLive(), sales: await softwareCheckoutEnabled(), products: { forge: forgeEnrollment(), orbit: orbitEnrollment() } },
      {
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch {
    return Response.json(
      { error: "Could not confirm your license. Refresh before retrying." },
      { status: 409 },
    );
  }
}

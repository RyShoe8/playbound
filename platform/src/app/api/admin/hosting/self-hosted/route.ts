import {
  managementEnabled,
  billingTest,
  billingLive,
  forgeEnrollment,
  orbitEnrollment,
} from "@/lib/selfHosted/availability";
import {
  requireAdminSession,
  requireAdminViewSession,
} from "@/lib/requireAdmin";
import { canWriteAdmin } from "@/lib/adminAccess";
import dbConnect from "@/lib/db";
import {
  PriceSyncError,
  canSyncSoftwarePrices,
  syncSoftwarePrices,
} from "@/lib/selfHosted/stripePrices";
import {
  softwareBillingEnabled,
  softwareCheckoutEnabled,
} from "@/lib/selfHosted/billing";
import { Accounts, grant, disconnect, plans } from "@/lib/selfHosted/registry";
import Journal from "@/lib/models/OrbitJournal";
import User from "@/lib/models/User";
import { normalizeUsername } from "@/lib/username";
import { z } from "zod";

export const maxDuration = 60;
const disabled = () =>
  Response.json({ error: "Private testing is disabled." }, { status: 404 });
export async function GET() {
  const { error, session } = await requireAdminViewSession();
  if (error) return error;
  const enabled = managementEnabled();
  const summary = {
    plans,
    pricesReady: enabled && (await softwareBillingEnabled()),
    canSync:
      enabled && canWriteAdmin(session?.user?.role) && canSyncSoftwarePrices(),
    stripeMode: billingLive() ? "live" : billingTest() ? "test" : "off",
    enabled,
    sandbox: billingTest() && (await softwareCheckoutEnabled()),
    live: billingLive() && (await softwareCheckoutEnabled()),
    forge: forgeEnrollment(),
    orbit: orbitEnrollment(),
    canManage: enabled && canWriteAdmin(session?.user?.role),
  };
  const headers = { "Cache-Control": "private, no-store" };
  if (!enabled) return Response.json({ ...summary, accounts: [] }, { headers });
  await dbConnect();
  const accounts = await Accounts.find({})
    .select(
      "owner active limit billingState billingInterval paidUntil billingCancel machines.id machines.name machines.lastSeen machines.cloud machines.claimUntil",
    )
    .sort({ updatedAt: -1 })
    .lean();
  const users = await User.find({ _id: { $in: accounts.map((a) => a.owner) } })
    .select("username")
    .lean();
  const pending = await Journal.find({})
    .select(
      "owner entry.id entry.stage entry.imported entry.region updatedAt createdAt",
    )
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.username]));
  return Response.json(
    {
      ...summary,
      attention: pending.flatMap((row) => {
        const a = accounts.find((x) => x.owner === row.owner);
        const m = a?.machines.find((x) => x.id === row.entry.id);
        const reason =
          !m || !a?.active
            ? "Disconnected"
            : row.entry.stage !== "connected" &&
                Date.now() - +row.createdAt > 1800000
              ? "Setup incomplete"
              : row.entry.stage === "connected" &&
                  (!m.lastSeen || Date.now() - +m.lastSeen > 900000)
                ? "No recent heartbeat"
                : null;
        return reason
          ? [
              {
                username: names.get(row.owner) || row.owner,
                region: row.entry.region,
                reference: row.entry.id.slice(0, 8),
                reason,
                imported: !!row.entry.imported,
              },
            ]
          : [];
      }),
      accounts: accounts.map((a) => ({
        ...a,
        active:
          a.active &&
          (!a.billingState ||
            Boolean(a.paidUntil && +a.paidUntil > Date.now())),
        username: names.get(a.owner) || a.owner,
      })),
    },
    { headers },
  );
}
const input = z.discriminatedUnion("op", [
  z
    .object({ op: z.literal("syncPrices"), mode: z.enum(["live", "test"]) })
    .strict(),
  z.object({
    op: z.literal("grant"),
    user: z.string().trim().min(1).max(200),
    limit: z.number().int(),
  }),
  z.object({
    op: z.literal("disconnect"),
    owner: z.string().regex(/^[a-f0-9]{24}$/),
    id: z.string().uuid(),
  }),
  z.object({
    op: z.literal("suspend"),
    owner: z.string().regex(/^[a-f0-9]{24}$/),
  }),
]);
export async function POST(req: Request) {
  if (!managementEnabled()) return disabled();
  const { error, session } = await requireAdminSession();
  if (error) return error;
  if (!session?.user?.id)
    return Response.json({ error: "Admin required" }, { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ error: "JSON required" }, { status: 415 });
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "Invalid request" }, { status: 400 });
  const data = parsed.data;
  if (data.op === "syncPrices") {
    if (
      !canSyncSoftwarePrices() ||
      data.mode !== (billingLive() ? "live" : "test")
    )
      return Response.json(
        {
          error:
            "Refresh billing status and pause software sales before syncing.",
        },
        { status: 409 },
      );
    try {
      return Response.json(await syncSoftwarePrices());
    } catch (error) {
      const reason = error instanceof PriceSyncError ? error.message : null;
      const details = error as { type?: string; code?: string; param?: string; statusCode?: number; requestId?: string };
      console.error("[forge-prices] Sync failed", reason ?? {
        type: details?.type, code: details?.code, param: details?.param,
        status: details?.statusCode, request: details?.requestId,
      });
      return Response.json(
        {
          error: reason ??
            "Stripe could not verify the complete price list. Check the products and portal permissions, then retry.",
        },
        { status: 502 },
      );
    }
  }
  await dbConnect();
  try {
    if (data.op === "grant") {
      const q = data.user.replace(/^@/, "");
      const user = await User.findOne(
        q.includes("@")
          ? { email: q.toLowerCase() }
          : {
              $or: [
                { usernameNormalized: normalizeUsername(q) },
                { username: q },
              ],
            },
      ).select("_id disabled");
      if (!user || user.disabled)
        return Response.json(
          { error: "No active account found." },
          { status: 404 },
        );
      await grant(String(user._id), data.limit, String(session.user.id));
    } else if (data.op === "disconnect") await disconnect(data.owner, data.id);
    else {
      const change = await Accounts.updateOne(
        { owner: data.owner, billingKey: { $exists: false } },
        {
          $set: { active: false, machines: [] },
          $unset: { pending: 1, pendingUntil: 1 },
        },
      );
      if (!change.matchedCount)
        return Response.json(
          { error: "Only manual grants can be suspended here." },
          { status: 409 },
        );
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      {
        error:
          "Check the machine allowance and connected machines before retrying.",
      },
      { status: 409 },
    );
  }
}

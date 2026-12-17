import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import PlatformLimits from "@/lib/models/PlatformLimits";
import { getPoolStatus, invalidatePoolStatus } from "@/lib/entitlements/pool";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { PARTY_STRUCTURAL_MAX } from "@/lib/playTogether/types";
import { firstZodErrorMessage } from "@/lib/zodError";

/**
 * The free party pool, and the rails around it.
 *
 * Read returns the settings alongside live usage, because the number that
 * decides whether the pool is the right size is how much of it is spoken for —
 * setting it blind is guesswork.
 *
 * Every field is optional so one can be changed without restating the rest: a
 * whole-document write is how a stale form silently reverts someone else's
 * edit, which is the same reason the game routes are split by concern.
 */

const limitsSchema = z
  .object({
    freePartySlotPool: z.number().int().min(0).max(100_000).optional(),
    /*
     * Two is the floor because a party of one is not a party. The ceiling is
     * the runaway guard on the document, not a business number — everything
     * below it is a decision for whoever is running the platform.
     */
    maxFreePartySize: z.number().int().min(2).max(PARTY_STRUCTURAL_MAX).optional(),
    launcherAutoUpdates: z.boolean().optional(),
    partyBoostEnabled: z.boolean().optional(),
    partyBoostSeats: z.number().int().min(0).max(64).optional(),
    partyBoostPoolReservePercent: z.number().int().min(0).max(100).optional(),
    partyServerIdleMinutes: z.number().int().min(1).max(1440).optional(),
    savedWorldRetentionDays: z.number().int().min(1).max(3650).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;

  try {
    await dbConnect();
    const [limits, usage] = await Promise.all([
      PlatformLimits.findOne({ singletonKey: "default" }).lean(),
      getPoolStatus(),
    ]);
    return NextResponse.json({
      limits: limits ?? {
        singletonKey: "default",
        freePartySlotPool: 200,
        maxFreePartySize: 8,
        partyBoostEnabled: false,
        partyBoostSeats: 4,
        partyBoostPoolReservePercent: 20,
        partyServerIdleMinutes: 10,
        savedWorldRetentionDays: 30,
      },
      usage,
    });
  } catch (err) {
    console.error("Platform limits read error:", err);
    return NextResponse.json({ error: "Failed to load platform limits" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;

  try {
    const patch = limitsSchema.parse(await req.json());

    await dbConnect();
    const limits = await PlatformLimits.findOneAndUpdate(
      { singletonKey: "default" },
      { $set: patch, $setOnInsert: { singletonKey: "default" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    /*
     * Report usage against the new figure so the caller sees immediately
     * whether they have set the pool below what is already claimed. That is
     * allowed — nobody is evicted, slots are held until their member leaves —
     * but it does mean no new joins until usage falls back under the line, and
     * an admin should not have to work that out from two separate screens.
     */
    invalidatePoolStatus();
    const usage = await getPoolStatus();
    return NextResponse.json({ success: true, limits, usage });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    }
    console.error("Platform limits update error:", err);
    return NextResponse.json({ error: "Failed to update platform limits" }, { status: 500 });
  }
}

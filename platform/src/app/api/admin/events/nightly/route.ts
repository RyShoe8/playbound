import { NextResponse } from "next/server";
import {
  requireAdminSession,
  requireAdminViewSession,
} from "@/lib/requireAdmin";
import AutomatedEventConfig from "@/lib/models/AutomatedEventConfig";
import {
  DEFAULT_NIGHTLY,
  normalizeNightly,
  scheduleNights,
} from "@/lib/events/nightlySchedule";
import { eventInventory } from "@/lib/events/hosting";

export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  const { choices } = await eventInventory();
  const config = await AutomatedEventConfig.findOne({ key: "global" })
    .select("nightly")
    .lean();
  return NextResponse.json({
    nightly: config?.nightly || DEFAULT_NIGHTLY,
    choices,
  });
}
export async function POST(req: Request) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  try {
    const config = normalizeNightly(await req.json());
    const { days } = await scheduleNights(config, new Date(), true);
    return NextResponse.json({ days });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not preview" },
      { status: 400 },
    );
  }
}
export async function PUT(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;
  let nightly;
  try {
    nightly = normalizeNightly(await req.json());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Invalid schedule" },
      { status: 400 },
    );
  }
  const { choices } = await eventInventory();
  for (const g of nightly.games.filter((g) => g.enabled)) {
    const c = choices.find(
      (c) => c.slug === g.slug && c.editionSlug === (g.editionSlug || null),
    );
    if (!c || (g.hostingMode === "hosted" && !c.hosted))
      return NextResponse.json(
        {
          error:
            g.slug +
            " · " +
            (c?.reason || "Choose a published multiplayer option"),
        },
        { status: 409 },
      );
  }
  await AutomatedEventConfig.findOneAndUpdate(
    { key: "global" },
    { $set: { nightly, enabled: false } },
    { upsert: true, new: true, runValidators: true },
  );
  return NextResponse.json({ ok: true, nightly });
}

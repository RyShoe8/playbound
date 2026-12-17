import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { requireAdminSession } from "@/lib/requireAdmin";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { fetchGameHostHealth } from "@/lib/gameHost/client";
import { profileSettingsSchema, validateProfileReadiness } from "@/lib/communityHosting/profileSettings";
import { getEffectiveEnvelope } from "@/lib/communityHosting/reconcile";
import { loadRotationCatalog } from "@/lib/communityHosting/loadRotationCatalog";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";

export async function PUT(req: Request, context: { params: Promise<{ key: string }> }) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  const { key } = await context.params;
  const normalizedKey = key.toLowerCase();
  if (!/^[a-z0-9_-]+:[a-z0-9_.-]+$/.test(normalizedKey)) return NextResponse.json({ error: "Invalid profile key" }, { status: 400 });
  const body = await req.json().catch(() => null);
  // Removal must work even for retired recipes and legacy, unverified profiles.
  // Never recreate a missing profile or overwrite its calibration and settings.
  if (body?.enabled === false && Object.keys(body).length === 1) {
    await dbConnect();
    const result = await CommunityServerProfile.updateOne(
      { key: normalizedKey },
      { $set: { enabled: false, rotationEligible: false, updatedBy: session!.user.id } }
    );
    if (!result.matchedCount) return NextResponse.json({ error: "Profile no longer exists" }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  const parsed = profileSettingsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid profile settings" }, { status: 400 });
  await dbConnect();
  const current = await CommunityServerProfile.findOne({ key: normalizedKey }).lean();

  const [gameSlug, editionPart] = normalizedKey.split(":");
  const editionSlug = editionPart === "base" ? null : editionPart;
  let recipeSlug = profileRecipeSlug({ gameSlug, editionSlug });
  if (parsed.data.enabled) {
    const health = await fetchGameHostHealth();
    const ready = new Set(Object.entries(health.configured ? health.health.gameStatus ?? {} : {})
      .filter(([, state]) => state.ready).map(([slug]) => slug));
    const choices = await loadRotationCatalog(current ? [current] : [], ready);
    const choice = choices.get(normalizedKey);
    if (!choice?.ready) {
      return NextResponse.json({ error: "Check the published dedicated integration and VPS readiness before enabling rotation." }, { status: 409 });
    }
    recipeSlug = choice.recipeSlug;
  }
  const base = current ? null : await CommunityServerProfile.findOne({
    gameSlug,
    $or: [{ editionSlug: null }, { key: `${gameSlug}:base` }],
  }).lean();

  const sampleCount = current?.sampleCount ?? base?.sampleCount ?? 0;
  const effective = getEffectiveEnvelope(current?.envelope || base?.envelope, gameSlug, sampleCount);
  const cpuCores = effective.cpuCores;
  const ramBytes = effective.ramBytes;
  const measuredThroughPlayers = current?.envelope?.measuredThroughPlayers ?? base?.envelope?.measuredThroughPlayers ?? 0;

  const reason = validateProfileReadiness(parsed.data, {
    sampleCount,
    cpuCores,
    ramBytes,
    measuredThroughPlayers,
  });
  if (reason) return NextResponse.json({ error: reason }, { status: 400 });

  /*
   * The envelope is written in exactly one operator. Setting it in both $set
   * and $setOnInsert is a MongoDB path conflict, which failed every save of a
   * game/edition that had no profile yet with a 500 ("Could not save").
   */
  const needsEnvelope = !current?.envelope?.cpuCores || !current?.envelope?.ramBytes;
  const envelope = current ? { cpuCores, ramBytes, measuredThroughPlayers } : base?.envelope || { cpuCores, ramBytes, measuredThroughPlayers };
  const updated = await CommunityServerProfile.findOneAndUpdate(
    { key: normalizedKey },
    {
      $set: {
        ...parsed.data,
        recipeSlug,
        updatedBy: session!.user.id,
        ...(needsEnvelope ? { envelope } : {}),
      },
      $setOnInsert: {
        key: normalizedKey,
        gameSlug,
        editionSlug,
        sampleCount,
      },
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return NextResponse.json({ ok: true, profile: updated });
}

import {readyRecipes} from "@/lib/gameHost/readiness";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { requireAdminSession } from "@/lib/requireAdmin";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { fetchGameHostHealth } from "@/lib/gameHost/client";
import { profileSettingsSchema, slotOverrideSchema, validateProfileReadiness } from "@/lib/communityHosting/profileSettings";
import { communitySlotCap, communitySlotOptions, getEffectiveEnvelope } from "@/lib/communityHosting/reconcile";
import { loadRotationCatalog } from "@/lib/communityHosting/loadRotationCatalog";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";

function slotError(recipe: string, value: number | null | undefined, gameMaxPlayers?: number | null) {
  if (value == null) return null;
  const cap = communitySlotCap(recipe, gameMaxPlayers);
  if (cap === null) return NextResponse.json({ error: "No verified slot limit is available for this server." }, { status: 400 });
  if (value > cap) return NextResponse.json({ error: `This server supports up to ${cap} slots.` }, { status: 400 });
  if (!communitySlotOptions(recipe, cap).includes(value)) return NextResponse.json({ error: "Select a supported server slot count." }, { status: 400 });
  return null;
}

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
  // A slot edit must never re-enable a removed profile or overwrite its other settings.
  if (body && Object.hasOwn(body, "maxPlayersOverride") && Object.keys(body).length === 1) {
    const slots = slotOverrideSchema.safeParse(body);
    if (!slots.success) return NextResponse.json({ error: "Choose a whole number from 2 to 64 or the default." }, { status: 400 });
    await dbConnect();
    const profile = await CommunityServerProfile.findOne({ key: normalizedKey, enabled: true }).lean();
    if (!profile) return NextResponse.json({ error: "Profile is no longer in rotation." }, { status: 409 });
    const choices = await loadRotationCatalog([profile], new Set());
    const choice = choices.get(normalizedKey);
    if (!choice) return NextResponse.json({ error: "This game is no longer eligible." }, { status: 409 });
    const invalid = slotError(choice.recipeSlug, slots.data.maxPlayersOverride, choice.gameMaxPlayers);
    if (invalid) return invalid;
    const result = await CommunityServerProfile.updateOne(
      { _id: profile._id, enabled: true },
      { $set: { maxPlayersOverride: slots.data.maxPlayersOverride, updatedBy: session!.user.id } },
      { runValidators: true }
    );
    if (!result.matchedCount) return NextResponse.json({ error: "Profile changed. Refresh and try again." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  const parsed = profileSettingsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid profile settings" }, { status: 400 });
  await dbConnect();
  const current = await CommunityServerProfile.findOne({ key: normalizedKey }).lean();

  const [gameSlug, editionPart] = normalizedKey.split(":");
  const editionSlug = editionPart === "base" ? null : editionPart;
  let recipeSlug = profileRecipeSlug({ gameSlug, editionSlug });
  let gameMaxPlayers: number | null = null;
  if (parsed.data.enabled) {
    const health = await fetchGameHostHealth();
    const ready = readyRecipes(health.configured?health.health:undefined);
    const choices = await loadRotationCatalog(current ? [current] : [], ready);
    const choice = choices.get(normalizedKey);
    if (!choice?.ready) {
      return NextResponse.json({ error: "Check the published dedicated integration and VPS readiness before enabling rotation." }, { status: 409 });
    }
    recipeSlug = choice.recipeSlug;
    gameMaxPlayers = choice.gameMaxPlayers;
  }
  if (!parsed.data.enabled && parsed.data.maxPlayersOverride != null) return NextResponse.json({ error: "Enable rotation before setting slots." }, { status: 400 });
  const invalid = slotError(recipeSlug, parsed.data.maxPlayersOverride, gameMaxPlayers);
  if (invalid) return invalid;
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

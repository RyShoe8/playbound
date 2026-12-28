import { forComputer, checkDisplay } from "@/lib/hardware/display";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import { hardwareForRatings } from "@/lib/hardware/hardwareForRatings";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { getGame } from "@/lib/catalog";
import { getEditionById, getEditionBySlug } from "@/lib/editions";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { getMod } from "@/lib/mods";
import {
  effectiveHardwareRequirements,
  evaluateCompatibility,
  type HardwareRequirementsBlock,
  type ModHardwareRequirements,
} from "@/lib/hardware";
import { parseFreeTextRequirementsBlock } from "@/lib/hardware/parseFreeTextRequirements";
import { trackServerEvent } from "@/lib/telemetry/server/trackServerEvent";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const gameSlug = url.searchParams.get("gameSlug")?.trim();
  if (!gameSlug) {
    return NextResponse.json({ error: "gameSlug required" }, { status: 400 });
  }

  const editionSlug = url.searchParams.get("editionSlug")?.trim() || null;
  /** Which PC to evaluate against; without one, the account's most recently synced PC. */
  const deviceId = url.searchParams.get("deviceId")?.trim() || null;
  const modSlugs = (url.searchParams.get("modSlugs") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const userId = await getFriendsUserId(req);
  await dbConnect();

  /*
   * Testing games included: this route only reads requirements to answer "will
   * this run on my PC", and a game being unpublished is exactly when someone is
   * checking it. Without this the panel 404s and — because the client reads
   * `data?.result ?? null` — shows nothing rather than an error, so the check
   * silently does nothing on every testing entry.
   */
  const game = await getGame(gameSlug, { includeTesting: true });
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  let edition: Awaited<ReturnType<typeof getEditionBySlug>>;
  if (editionSlug) {
    try {
      // A hidden edition is still reachable by direct URL. Resolve its actual
      // recipe before deciding whether the listing game's specs apply.
      edition = await getEditionBySlug(game, editionSlug, { includeHidden: true });
      if (!edition) {
        const byId = await getEditionById(editionSlug);
        if (byId?.gameSlug === gameSlug) edition = byId;
      }
    } catch {
      /* ignore */
    }
  }
  const editionText = edition?.requirements;
  const editionBlock = edition?.hardwareRequirements ?? (editionText ? parseFreeTextRequirementsBlock(editionText) : null);

  const modBlocks: ModHardwareRequirements[] = [];
  for (const slug of modSlugs) {
    const mod = await getMod(slug).catch(() => null);
    if (mod?.baseGameSlug === gameSlug && mod.hardwareRequirements) {
      modBlocks.push(mod.hardwareRequirements);
    }
  }

  const gameHardwareBlock =
    (game.hardwareRequirements as HardwareRequirementsBlock | null | undefined) ||
    parseFreeTextRequirementsBlock(game.systemRequirements);

  const userCompat = userId ? await hardwareForRatings(userId, deviceId) : null;
  const hasProfile = !!userCompat;

  const requirements = effectiveHardwareRequirements(
    edition && externalPrerequisite(edition) ? null : forComputer(gameHardwareBlock, game.systemRequirements, userCompat?.osFamily),
    forComputer(editionBlock, editionText, userCompat?.osFamily),
    modBlocks
  );
  const result = evaluateCompatibility(userCompat, requirements);

  if (userId) {
    void trackServerEvent({
      event: "compatibility_checked",
      properties: {
        gameSlug,
        verdict: result.verdict,
        hasProfile,
        deviceId,
      },
      userId,
    });
  }

  return NextResponse.json({
    hasProfile,
    requirements,
    result: { ...result, display: checkDisplay(result) },
  });
}

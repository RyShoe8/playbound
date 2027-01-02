import { cache } from "react";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import { serverEditionIndex, publicServerEdition } from "./serverEditions";
import { isNonDedicatedCatalogGame } from "./nonDedicatedCatalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { rotationFromIndex } from "@/lib/communityHosting/rotationCatalog";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import { pendingEditions, pendingGameRequirement, rentalProfileAllowed, isPendingEditionOnlyGame } from "@/lib/dedicatedHosting/pendingGames";
import { fetchGameHostHealth, type GameHostHealth } from "./client";
import { getPartyHostableGame } from "./catalog";
import { inspectRecipe, readyRecipes } from "./readiness";
import boundaries from "../../../game-host/network/room-ports.json";
import { rentalTrial, trialFor } from "./stagingGames";

let last: { at: number; health: GameHostHealth } | undefined;
let pending:
  | Promise<Awaited<ReturnType<typeof fetchGameHostHealth>>>
  | undefined;
async function snapshotHealth() {
  pending ??= fetchGameHostHealth().finally(() => {
    pending = undefined;
  });
  const result = await pending;
  if (
    result.configured &&
    result.health.gameStatus &&
    result.health.ok !== false
  ) {
    last = { health: result.health, at: Date.now() };
    return { ...last, stale: false, degraded: false };
  }
  return {
    health: last?.health,
    degraded: true,
    at: last?.at ?? null,
    stale: !last || Date.now() - last.at > 900000,
  };
}
export async function catalogSnapshot() {
  await dbConnect();
  const [games, editions, profiles, node, probe] = await Promise.all([
    CatalogGame.find({})
      .select(
        "slug title status published features maxPlayers multiplayer tags launchMethods coverImage playboundSupported",
      )
      .lean(),
    Edition.find({})
      .select(
        "gameSlug slug name status visibility features isDefault suppressesSeed multiplayer",
      )
      .lean(),
    CommunityServerProfile.find({})
      .select(
        "key gameSlug editionSlug recipeSlug enabled maxPlayersOverride envelope sampleCount verification blockedReason",
      )
      .lean(),
    CommunityHostingConfig.findOne({ key: "global" })
      .select("node.regionKey")
      .lean(),
    snapshotHealth(),
    ensureCatalogIntegrations(),
  ]);
  const region = String(node?.node?.regionKey || "us-central");
  const ready = readyRecipes(probe.stale ? undefined : probe.health);
  const editionMap = serverEditionIndex(editions);
  const inventory = rotationFromIndex(games, editionMap, profiles, ready, true);
  const hostedGames = new Set(Array.from(inventory.values(), row => row.gameSlug));
  const gamesBySlug = new Map(games.map((g) => [g.slug, g]));
  const byKey = new Map(profiles.map((p) => [p.key, p]));
  const keys = new Set([
    ...inventory.keys(),
    ...games
      .filter(
        (g) =>
          !isNonDedicatedCatalogGame(g.slug, g.title) &&
          !isPendingEditionOnlyGame(g.slug) &&
          (g.features?.includes("Dedicated Servers") || pendingGameRequirement(g.slug)) &&
          !hostedGames.has(g.slug),
      )
      .map((g) => g.slug + ":base"),
    ...games.filter((g) => rentalTrial(g.slug)).map((g) => g.slug + ":base"),
    ...Array.from(editionMap.keys()).filter((k) => rentalTrial(...split(k))),
    ...Array.from(pendingEditions.keys()).filter((key) => {
      const ed = editionMap.get(key);
      return ed && gamesBySlug.has(ed.gameSlug) && ed.status === "active" &&
        !("suppressesSeed" in ed && ed.suppressesSeed);
    }),
  ]);
  function split(k: string): [string, string | null] {
    const [g, e] = k.split(":");
    return [g, e === "base" ? null : e];
  }
  function describe(key: string) {
    const [slug, edition] = split(key),
      game = gamesBySlug.get(slug),
      ed = editionMap.get(key),
      profile = byKey.get(key);
    const entry = inventory.get(key),
      trial = rentalTrial(slug, edition);
    const runtimeRecipe = profileRecipeSlug({
      gameSlug: slug,
      editionSlug: edition,
      recipeSlug: profile?.recipeSlug,
    });
    const recipe = trial?.slug || entry?.recipeSlug || runtimeRecipe;
    // Pending editions that share the parent executable need their own
    // startup evidence. The host reports only one test per recipe.
    const baseOnly = pendingEditions.has(key) && recipe === slug;
    const state = inspectRecipe(probe.health, recipe, probe.stale, baseOnly ? "base-only" : "recipe");
    const publication = game ? normalizeStatus(game) : "missing";
    const visible = !edition || publicServerEdition(ed);
    const ports = Object.hasOwn(boundaries, recipe)
      ? boundaries[recipe as keyof typeof boundaries]
      : null;
    const prerequisite = pendingEditions.get(key) ?? pendingGameRequirement(slug);
    const mappingMismatch = recipe !== runtimeRecipe ||
      (profile &&
        (profile.gameSlug !== slug ||
          (profile.editionSlug || null) !== edition));
    const reason = prerequisite || (mappingMismatch
        ? "Profile mapping mismatch"
        : !entry && !trial
          ? "No supported recipe"
          : !ports ||
              !ports.public.every((port) => Object.hasOwn(ports.limits, port))
            ? "Port protection needed"
            : state.reason);
    const ready = !prerequisite && reason === "Ready";
    const verified = ready && state.verified;
    const published =
      publication === "published" &&
      visible &&
      game?.playboundSupported !== false;
    const rental = Boolean(
      (!trialFor(slug, edition) || trial) && rentalProfileAllowed(key),
    );
    const eventHosting = Boolean(
      entry &&
        verified &&
        published &&
        profile?.enabled &&
        profile.verification !== "blocked" &&
        !trial,
    );
    return {
      ...state,
      // Report the existing party service independently, including for games
      // still in Testing. Do not use this signal for rental, rotation, event, or edition eligibility.
      partyStartupVerified: Boolean(!edition && !trial && game && !probe.degraded &&
        !mappingMismatch && state.verified && ports?.public.length &&
        ports.public.every(port => Object.hasOwn(ports.limits, port)) &&
        getPartyHostableGame(slug)?.slug === recipe),
      verified,
      ready,
      reason,
      prerequisite,
      key,
      slug,
      edition,
      title: String(game?.title || slug),
      name: String(ed?.name || edition || "Base game"),
      publication,
      visible,
      published,
      rental,
      eventHosting,
      region,
      eligible: published && verified && rental,
      samples: Number(profile?.sampleCount || 0),
      ram: Number(profile?.envelope?.ramBytes || 0),
      cpu: Number(profile?.envelope?.cpuCores || 0),
      maxPlayers: game?.maxPlayers ?? null,
      occupancy:probe.health?.occupancyQueries?.includes(recipe)??null,
      archived: probe.health?.gameStatus?.[recipe]?.storage === "rogly",
    };
  }
  const rows = Array.from(keys, describe);
  return {
    rows,
    describe,
    region,
    at: probe.at,
    stale: probe.stale,
    degraded: probe.degraded,
    campaignRooms:probe.health?.campaignRooms??null,
    games,
    editionMap,
    profiles,
    ready: new Set(rows.filter((r) => r.eligible).map((r) => r.key)),
  };
}
export const loadServerInventory = cache(catalogSnapshot);
export type ServerOption = ReturnType<
  Awaited<ReturnType<typeof catalogSnapshot>>["describe"]
>;

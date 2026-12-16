/**
 * The real registry lookups behind computeGameIntegrations.
 *
 * Phase 3 of the integration plan moves each of these code lists into the
 * catalog entry. Until then this file is the one place that knows where they
 * live, so the status grid points at the right source for every answer.
 */
import { MULTIPLAYER_ADAPTERS, getMultiplayerAdapter } from "@/lib/multiplayer/adapters";
import { isPartyAdapterSlug } from "@/lib/multiplayer/partyAdapterSlugs";
import { canUseCouch } from "@/lib/multiplayer/hostModes";
import { DEDICATED_ONLY_GAMES, getPartyHostableGame } from "@/lib/gameHost/catalog";
import { PENDING_DEDICATED_GAMES } from "@/lib/dedicatedHosting/pendingGames";
import { supportsSavedWorlds } from "@/lib/savedWorldGames";
import { hasServerProvider } from "@/lib/servers/registry";
import type { RegistryLookups } from "./status";
import { catalogIntegrations } from "./overlay";

const REGISTERED_ADAPTERS = new Set(Object.values(MULTIPLAYER_ADAPTERS));

export const codeRegistries: RegistryLookups = {
  adapter(slug) {
    const adapter = getMultiplayerAdapter(slug);
    return {
      registered: Boolean(catalogIntegrations(slug)?.multiplayer) || REGISTERED_ADAPTERS.has(adapter),
      adapterType: adapter.adapterType,
      optionalLan: adapter.adapterType === "official" && !!adapter.virtualLan?.inGameSteps?.length,
      notes: adapter.notes,
    };
  },
  inPartyList: (slug) => isPartyAdapterSlug(slug),
  canUseCouch: (slug) => canUseCouch(slug),
  dedicatedServer(slug, editionSlug) {
    const hosted = getPartyHostableGame(slug, editionSlug) ?? (Object.hasOwn(DEDICATED_ONLY_GAMES, slug) ? DEDICATED_ONLY_GAMES[slug] : null);
    return hosted ? { title: hosted.title, port: hosted.defaultPort, protocol: hosted.protocol } : null;
  },
  pendingDedicated(slug) {
    return catalogIntegrations(slug)?.dedicatedServerPending ?? PENDING_DEDICATED_GAMES.find((g) => g.gameSlug === slug)?.requirement ?? null;
  },
  savedWorlds: (slug) => supportsSavedWorlds(slug),
  hasPlayerCounter: (slug) => hasServerProvider(slug),
};

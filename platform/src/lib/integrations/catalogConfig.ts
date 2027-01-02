/**
 * `integrations` on a catalog entry: the per-game wiring that used to live in
 * code registries (MULTIPLAYER_ADAPTERS, PARTY_ADAPTER_SLUGS, the couch sets,
 * HOSTABLE_GAMES, SAVED_WORLD_GAMES, PENDING_DEDICATED_GAMES, the player-count
 * registry) plus the pipeline's per-system status.
 *
 * Catalog data wins over the code registry for the same game, so a new game is
 * wired by a catalog edit (admin Multiplayer tab, a catalog wave, or the
 * Nucleas Game integrator) and needs no code change. VPS server recipes are the
 * one exception: they run processes, so they stay reviewed code in game-host/.
 *
 * Types and schema only; safe to import anywhere.
 */
import { z } from "zod";
import { INTEGRATION_STATUSES, INTEGRATION_SYSTEMS, normalizeIntegrationStatus } from "./types";

const protocol = z.enum(["udp", "tcp", "both"]);
const steps = z.array(z.string().trim().min(1).max(500)).max(12);

export const multiplayerConfigSchema = z.object({
  adapterType: z.enum(["playbound-native", "managed-server", "direct-ip", "virtual-lan", "official"]),
  tier: z.enum(["tier1_improved", "tier2_automated_server", "tier3_official"]).optional(),
  protocol: z.enum(["enet", "gns", "udp", "tcp", "quake", "doom", "custom", "official"]).optional(),
  host: z
    .object({
      launch: z.boolean().optional(),
      port: z.number().int().min(1).max(65535).optional(),
      protocol: protocol.optional(),
      binaryHint: z.string().max(200).optional(),
      argsTemplate: z.array(z.string().max(200)).max(40).optional(),
      configFile: z.string().max(200).optional(),
      configKeys: z.array(z.string().max(200)).max(40).optional(),
      configValues: z.record(z.string().max(200), z.string().max(200)).optional(),
      leaderJoins: z.boolean().optional(),
    })
    .strict()
    .optional(),
  client: z
    .object({
      launchArguments: z.array(z.string().max(200)).max(40).optional(),
      inGameJoinPrompt: z.boolean().optional(),
      requiresRoomCode: z.boolean().optional(),
      inGameSteps: steps.optional(),
    })
    .strict()
    .optional(),
  virtualLan: z
    .object({
      /** Only the original executable can use this party route. */
      baseOnly: z.boolean().optional(),
      requiresBroadcast: z.boolean().optional(),
      adapterFile: z.string().max(300).optional(),
      hostPort: z.number().int().min(1).max(65535).optional(),
      inGameSteps: steps.optional(),
    })
    .strict()
    .optional(),
  selfHost: z
    .object({
      port: z.number().int().min(1).max(65535),
      protocol,
      verified: z.boolean(),
      inGameSteps: steps.optional(),
    })
    .strict()
    .optional(),
  notes: z.string().max(2000).optional(),
}).strict();

export const dedicatedServerConfigSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    port: z.number().int().min(1).max(65535),
    portEnd: z.number().int().min(1).max(65535),
    protocol,
    /** The server keeps a world between sessions. */
    savedWorlds: z.boolean().optional(),
  })
  .strict()
  .refine((s) => s.portEnd >= s.port, { message: "portEnd must be >= port", path: ["portEnd"] });

export const playerCounterConfigSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("steam-concurrent"), appId: z.number().int().positive(), label: z.string().max(120).optional() }).strict(),
]);

export const originalMultiplayerSchema = z.enum(["online", "lan", "local"]);

export const integrationStatusEntrySchema = z
  .object({
    status: z.preprocess(normalizeIntegrationStatus, z.enum(INTEGRATION_STATUSES)),
    detail: z.string().max(500),
    evidence: z.string().max(2000).optional(),
    checkedAt: z.string().max(40).optional(),
    runId: z.string().max(80).optional(),
  })
  .strict();

export const catalogIntegrationsSchema = z
  .object({
    multiplayer: multiplayerConfigSchema.optional(),
    /** Start Party. Defaults to on for every non-official adapter. */
    party: z.object({ enabled: z.boolean() }).strict().optional(),
    couch: z.object({ mode: z.enum(["local", "online"]) }).strict().optional(),
    /** For managed-server games: the client can host too (evidence required). */
    clientHosting: z.object({ verified: z.boolean(), evidence: z.string().max(500) }).strict().optional(),
    dedicatedServer: dedicatedServerConfigSchema.optional(),
    /** Why PlayBound cannot host this game yet. */
    dedicatedServerPending: z.string().trim().min(1).max(500).optional(),
    playerCounter: playerCounterConfigSchema.optional(),
    /**
     * The multiplayer the game shipped with, before PlayBound. "lan" or
     * "local" means PlayBound is what puts it online, so the game page shows
     * the Online multiplayer feature. Unset or "online" shows nothing: a game
     * like Battlefield 1942 always had internet play.
     */
    originalMultiplayer: originalMultiplayerSchema.optional(),
    /** Written by the add-game pipeline: what it did and checked, per system. */
    status: z.partialRecord(z.enum(INTEGRATION_SYSTEMS), integrationStatusEntrySchema).optional(),
  })
  .strict();

export type CatalogIntegrations = z.infer<typeof catalogIntegrationsSchema>;
export type MultiplayerConfig = z.infer<typeof multiplayerConfigSchema>;

/** Parse stored data leniently: a bad block is ignored rather than breaking the game. */
export function parseCatalogIntegrations(value: unknown): CatalogIntegrations | null {
  if (!value || typeof value !== "object") return null;
  const parsed = catalogIntegrationsSchema.safeParse(value);
  if (!parsed.success) {
    console.warn("[integrations] ignoring invalid catalog integrations:", parsed.error.issues[0]?.message);
    return null;
  }
  return parsed.data;
}

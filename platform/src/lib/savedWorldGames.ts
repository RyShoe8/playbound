import { catalogIntegrations } from "@/lib/integrations/overlay";

/** Client-safe: games whose dedicated server keeps a world between sessions. */
const SAVED_WORLD_GAMES = new Set(["morrowind", "vintage-story"]);

export function supportsSavedWorlds(gameSlug: string | null | undefined): boolean {
  if (!gameSlug) return false;
  const cfg = catalogIntegrations(gameSlug)?.dedicatedServer;
  if (cfg) return Boolean(cfg.savedWorlds);
  return SAVED_WORLD_GAMES.has(gameSlug);
}

export type SavedWorldSummary = { id: string; name: string; lastPlayedAt: string | null };

import CatalogGame from "@/lib/models/CatalogGame";
import Edition from "@/lib/models/Edition";
import { editions } from "@/lib/data/editions";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import type { StoredProfileRef } from "@/lib/dedicatedHosting/hostableProfiles";
import { rotationCatalog } from "./rotationCatalog";

// Callers have connected to MongoDB. Read the parent even when only an
// edition-specific server appears in the agent's health response.
export async function loadRotationCatalog(profiles: StoredProfileRef[], ready: ReadonlySet<string>) {
  const [games, rows] = await Promise.all([
    CatalogGame.find({}).select("slug title status published maxPlayers").lean(),
    Edition.find({}).select("gameSlug slug name status visibility features isDefault suppressesSeed").lean(),
    ensureCatalogIntegrations(),
  ]);
  return rotationCatalog(games, rows, editions, profiles, ready);
}

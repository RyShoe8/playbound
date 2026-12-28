import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import type { CatalogModPublic } from "@/lib/mods";
import { externalPrerequisite, hasIndependentInstaller } from "@/lib/editionInstalled";
import { hasStructuredRequirements } from "@/lib/hardware/mergeRequirements";
import { parseFreeTextRequirementsBlock } from "@/lib/hardware/parseFreeTextRequirements";
import { hardwareFacts } from "@/lib/publicFacts/details";
import { pcListing } from "../../public/library-owned/pcCheck.mjs";

// The website and launcher must evaluate the same install, including edition-only mods.
export function modOverview(game: Game, mod: CatalogModPublic, edition?: Edition) {
  if (mod.baseGameSlug !== game.slug || (mod.editionSlug && !edition)) return null;
  const separate = edition && (externalPrerequisite(edition) || hasIndependentInstaller(edition));
  const score = edition?.soundtrack ?? (separate ? undefined : game.soundtrack);
  const added = hasStructuredRequirements({ min: mod.hardwareRequirements?.additional });
  // Match the compatibility API when a store only supplies free-text specs.
  const facts = hardwareFacts({
    game: added && !game.hardwareRequirements
      ? { ...game, hardwareRequirements: parseFreeTextRequirementsBlock(game.systemRequirements) }
      : game,
    edition: added && edition && !edition.hardwareRequirements
      ? { ...edition, hardwareRequirements: parseFreeTextRequirementsBlock(edition.requirements) }
      : edition,
    mod,
  });
  const title = edition?.name || game.title;
  return {
    soundtrack: score ? {
      title: edition?.soundtrack ? title : game.title,
      source: edition?.soundtrack ? "Edition" as const : "Base game" as const,
      soundtrack: score,
    } : null,
    // A lower RAM or storage value in the original store copy must not override
    // the merged minimum for a mod with its own hardware requirements.
    listing: added ? pcListing(null, null, facts) : pcListing(
      edition ? edition.requirements : game.systemRequirements,
      edition && !externalPrerequisite(edition) ? game.systemRequirements : undefined,
      facts, game.title
    ),
    scope: added ? "Checks " + title + " with " + mod.title + "."
      : "Checks " + title + " only. This mod has no separate PC requirements on file.",
    editionSlug: edition?.slug,
    modSlugs: added ? [mod.slug] : undefined,
  };
}

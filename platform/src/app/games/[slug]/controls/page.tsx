import { notFound, permanentRedirect } from "next/navigation";
import { canonicalSlugFor, getGame } from "@/lib/catalog";
import { privateMetadata } from "@/lib/seo";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";

/**
 * Controls live in the game hub tab, not a separate indexed page.
 * Kept as a permanent redirect so every indexed or shared /controls URL lands on
 * the game page and passes its ranking signals there.
 */
export async function generateMetadata() {
  return privateMetadata("Controls");
}

export default async function GameControlsRedirect({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await getGame(slug, { includeTesting: await viewerCanSeeTesting() });
  if (game) permanentRedirect(`/games/${game.slug}?tab=controls`);
  const canonical = await canonicalSlugFor(slug);
  if (canonical) permanentRedirect(`/games/${canonical}?tab=controls`);
  notFound();
}

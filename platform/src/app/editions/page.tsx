import { JsonLd, breadcrumbSchema, graph } from "@/components/JsonLd";
import { Suspense } from "react";
import { listGames } from "@/lib/catalog";
import { listEditionsForGames } from "@/lib/editions";
import { viewerCanSeeTesting } from "@/lib/requestIncludesTesting";
import { DiscoverFilters } from "@/components/DiscoverFilters";
import { CatalogDirectory } from "@/components/CatalogDirectory";
import { toEditionListing } from "@/lib/editionListing";
import { pageMetadata } from "@/lib/seo";
import DiscoverLoading from "../discover/loading";

export const metadata = pageMetadata({ title: "Editions", description: "Browse alternate builds, remasters, and community editions on PlayBound.", path: "/editions" });

export default async function EditionsPage() {
  const games = await listGames({ includeTesting: await viewerCanSeeTesting() });
  const byGame = await listEditionsForGames(games, { includeInactive: false });
  const editions = games.flatMap(game => toEditionListing(game, byGame.get(game.slug) || []));
  return <div className="space-y-4 px-4 py-6 sm:px-6 lg:px-8">
    <JsonLd data={graph(breadcrumbSchema([
      { name: "Home", path: "/" }, { name: "Editions", path: "/editions" },
    ]))} />
    <Suspense fallback={<DiscoverLoading />}><DiscoverFilters intro={<p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Browse alternate builds, remasters, and community editions from across the catalog.</p>} games={editions} noun="edition" /></Suspense>
    <CatalogDirectory title="All editions by name" entries={editions.map(e => ({ title: e.title, href: "/games/" + e.slug }))} />
  </div>;
}

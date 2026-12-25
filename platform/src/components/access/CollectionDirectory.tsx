"use client";

import { useDiscoveryMode } from "@/hooks/useDiscoveryMode";
import { useAccessTiers } from "@/components/AccessTiersProvider";
import { filterCollectionsByMode } from "@/lib/access/discoveryMode";
import type { GuideCover } from "../guides/catalog";
import { GuideShelf } from "../guides/GuideShelf";

export type DirectoryCollection = {
  slug: string;
  title: string;
  description: string;
  gameSlugs: string[];
};

export function CollectionDirectory({
  collections,
  covers,
}: {
  collections: DirectoryCollection[];
  covers: Record<string, GuideCover>;
}) {
  const { mode } = useDiscoveryMode();
  const tiers = useAccessTiers();
  const visible = filterCollectionsByMode(collections, mode, tiers);
  if (!visible.length)
    return <p>No collections match your settings. Switch to All Games to see every collection.</p>;

  return (
    <GuideShelf
      group="collections"
      covers={covers}
      items={visible.map((c) => ({
        slug: c.slug,
        title: c.title,
        summary: c.description,
        keys: c.gameSlugs,
        tag: `${c.gameSlugs.length} ${c.gameSlugs.length === 1 ? "game" : "games"}`,
      }))}
    />
  );
}

"use client";

import { useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { useAccessTiers } from "@/components/AccessTiersProvider";
import { tierFor } from "@/lib/access/tierMap";
import { accessPriceLabel } from "@/lib/access/discoveryMode";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { supportsController } from "@/lib/controller/support";
import { canOptimizeImage } from "@/lib/imageHosts";
import { cardSource } from "@/lib/artwork/card";
import { inPreview } from "@/lib/preview";
import type { DiscoverListingGame } from "@/lib/discoverListing";
import { mountDiscoveryPick, pickReason } from "../../public/library-owned/discoveryPick.mjs";
import "../../public/library-owned/discoveryPick.css";

function thumbnail(src?: string) {
  if (!src || !/^(https:\/\/|\/(?!\/))/i.test(src)) return;
  if (src.startsWith("/media/cards/")) return src;
  return canOptimizeImage(src) ? "/_next/image?url=" + encodeURIComponent(src) + "&w=384&q=75" : src;
}

type Game = DiscoverListingGame;
type Context = { playing: Record<string, number>; groupSize?: number };

export function DiscoveryPick({
  games,
  scope,
  playing,
  groupSize,
}: Context & { games: Game[]; scope: string }) {
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<ReturnType<typeof mountDiscoveryPick<Game>> | null>(null);
  const router = useRouter();
  const tiers = useAccessTiers();
  const { device } = useCompatibilityFilter();
  const context = useRef({ tiers, playing, groupSize });
  useLayoutEffect(() => {
    if (!root.current) return;
    const instance = mountDiscoveryPick<Game>(root.current, {
      open: (game) => router.push("/games/" + game.slug),
      reason(game) {
        const { tiers, playing, groupSize } = context.current;
        const tier = tierFor(tiers, game.parentGameSlug || game.slug);
        const access = game.editionSlug
          ? "Check edition requirements"
          : isBaseGameRequirement(game.access)
            ? "Base game required"
            : accessPriceLabel(tier.fromPriceCents, tier.tier, tier.priceSource);
        return pickReason(game, {
          groupSize,
          controller: supportsController(game),
          playing: playing[game.slug],
          access,
        });
      },
      // An alternate build should never be illustrated with the base game's
      // art just because the edition image failed to load.
      art: (game) =>
        [
          thumbnail(cardSource(game.linkedArt?.wide)),
          thumbnail(game.pickArt),
          game.editionSlug ? undefined : thumbnail(game.coverImage),
        ],
    });
    picker.current = instance;
    return () => {
      instance.destroy();
      picker.current = null;
    };
  }, [router]);
  useLayoutEffect(() => {
    context.current = { tiers, playing, groupSize };
    picker.current?.update(
      games.filter((g) => isGameCompatible(g, device.type)),
      scope,
    );
  }, [games, scope, tiers, playing, groupSize, device.type]);
  return inPreview("catalog") ? <div className="pb-discovery-pick" ref={root} hidden /> : null;
}

import Link from "next/link";
import { GameArt } from "@/components/GameArt";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";

import { hostingChoices } from "@/lib/dedicatedHosting/publicLineup";
const STATIC_COVERS = new Set(["openra", "xonotic", "supertuxkart", "mindustry", "openttd", "warzone-2100", "hedgewars"]);

export function HostingGameTile({ game, art, slots = 0, compact = false }: {
  game: PublicHostingGame;
  art?: HostingGameArt;
  slots?: number;
  compact?: boolean;
}) {
  const coverImage = art?.coverImage || (STATIC_COVERS.has(game.gameSlug) ? `/games/${game.gameSlug}/cover.webp` : undefined);
  return <Link prefetch={false} href={`/hosting/${game.gameSlug}`} className={`group flex overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/50 ${compact ? "items-center gap-3 p-2" : "flex-col"}`}>
    <GameArt game={{ art: art?.art || { from: "#1e293b", to: "#0f172a", icon: "Gamepad2" }, coverImage, title: game.title, status: "published" }} showTitle={false} iconSize="sm" className={compact ? "size-12 shrink-0 rounded-lg" : "aspect-[16/10] w-full"} />
    <div className={compact ? "min-w-0 flex-1" : "p-3"}>
      <p className="break-words text-sm font-semibold group-hover:text-primary">{game.title}</p>
      {game.gameSlug === "unfortunate-spacemen" && <p className="mt-1 text-xs text-muted-foreground">Requires a Steam server token</p>}
      {game.options ? game.options.map(o => {
        const max = Math.min(slots || o.max, o.max);
        return <p key={o.slug} className="mt-1 text-xs text-muted-foreground">{o.name} · {o.min === max ? max : o.min+"–"+max} slots</p>;
      }) : <p className="mt-1 text-xs text-muted-foreground">{hostingChoices(game).join(" · ")}</p>}
    </div>
  </Link>;
}

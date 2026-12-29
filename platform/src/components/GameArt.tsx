import { canOptimizeImage } from "@/lib/imageHosts";
import { cardSource } from "@/lib/artwork/card";
import { CoverImage } from "@/components/CoverImage";
import {
  Blocks,
  Bomb,
  Bug,
  Cog,
  Crosshair,
  Factory,
  Flag,
  Flame,
  Gamepad2,
  Landmark,
  Mountain,
  Orbit,
  Pill,
  Radar,
  Rocket,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Target,
  TrainFront,
  Truck,
  Zap,
  type IconType,
} from "@/components/icons";
import type { Game } from "@/lib/data/types";
import { Badge } from "@/components/ui/bits";
import { cn } from "@/lib/utils";

const icons: Record<string, IconType> = {
  Blocks,
  Bomb,
  Bug,
  Cog,
  Crosshair,
  Factory,
  Flag,
  Flame,
  Landmark,
  Mountain,
  Orbit,
  Pill,
  Radar,
  Rocket,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Target,
  TrainFront,
  Truck,
  Zap,
};

/**
 * Game cover: prefers a real coverImage, falls back to gradient + Lucide icon.
 */
export function GameArt({
  game,
  className,
  showTitle = true,
  edition = false,
  shape = "card",
  sizes = "(max-width: 768px) 50vw, 25vw",
  iconSize = "lg",
}: {
  game: Pick<Game, "art" | "coverImage" | "title" | "status" | "linkedArt">;
  shape?: "card" | "wide" | "poster";
  className?: string;
  showTitle?: boolean;
  edition?: boolean;
  sizes?: string;
  iconSize?: "sm" | "md" | "lg";
}) {
  // Avoid downloading a full master for an unoptimizable grid tile.
  const linked = shape === "poster" ? game.linkedArt?.poster : game.linkedArt?.wide;
  const logo = edition && shape === "card" ? game.linkedArt?.logo : undefined;
  const src = (shape === "card" ? cardSource(linked) || logo
    : shape === "wide" || canOptimizeImage(linked) ? linked : undefined) || game.coverImage;
  const Icon = icons[game.art.icon] ?? Gamepad2;
  const iconClass =
    iconSize === "sm" ? "size-8" : iconSize === "md" ? "size-14" : "size-20";

  return (
    <div
      className={cn(
        "relative isolate flex items-center justify-center overflow-hidden",
        className
      )}
      style={{
        background: `linear-gradient(135deg, ${game.art.from} 0%, ${game.art.to} 100%)`,
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 60% at 30% 20%, rgba(255,255,255,0.22), transparent 60%), radial-gradient(90% 70% at 80% 90%, rgba(0,0,0,0.38), transparent 55%)",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      />
      <Icon
        className={cn(iconClass, "relative text-white/85 drop-shadow-[0_4px_14px_rgba(0,0,0,0.45)]")}
      />
      {src ? (
        <CoverImage
          src={src}
          fallback={game.coverImage}
          fitBanner={edition}
          logo={logo}
          alt={`${game.title} cover art`}
          className="z-[1]"
          sizes={sizes}
        />
      ) : null}
      {showTitle && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-1.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-8 pb-2.5">
          <p className="min-w-0 truncate text-base font-bold text-white drop-shadow">{game.title}</p>
          {(game.status === "testing" || game.status === "ready") ? (
            <Badge tone="warn" className="shrink-0 text-[10px]">
              {game.status === "ready" ? "Ready" : "Testing"}
            </Badge>
          ) : null}
        </div>
      )}
    </div>
  );
}

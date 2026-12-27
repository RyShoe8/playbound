import Link from "next/link";
import { Play } from "@/components/icons";
import { LauncherInstallButton } from "@/components/LauncherInstallButton";
import { ModCard } from "@/components/ModCard";
import { safeQuery } from "@/lib/catalogPageQuery";
import type { Game } from "@/lib/data/types";
import { launcherPlayModUrl } from "@/lib/launcher";
import LibraryModEntry from "@/lib/models/LibraryModEntry";
import type { CatalogModPublic } from "@/lib/mods";
import { CatalogShelf } from "./CatalogShelf";

export async function CatalogModsShelf({ game, mods, userId }: {
  game: Game;
  mods: CatalogModPublic[];
  userId?: string;
}) {
  const installed = userId && mods.some(mod => mod.downloadKind !== "external")
    ? await safeQuery(() => LibraryModEntry.find({
        userId, installed: true, baseGameSlug: game.slug,
      }).select("modSlug").lean(), [])
    : [];
  const installedModSlugs = new Set(installed.map(row => String(row.modSlug)));
  return (
    <CatalogShelf label="mods">
      {mods.map((mod) => {
        const isExternal = mod.downloadKind === "external";
        const showPlay = installedModSlugs.has(mod.slug) && !isExternal;
        return (
          <ModCard
            key={mod.slug}
            mod={mod}
            baseGame={{
              slug: game.slug,
              title: game.title,
              coverImage: game.coverImage,
            }}
            meta={[
              isExternal
                ? "Opens in your browser via the launcher"
                : `Installs to ${mod.installRelativePath || "(game root)"}`,
              mod.sizeMB ? `~${mod.sizeMB} MB` : null,
              showPlay ? "Installed" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            actions={
              <>
                {showPlay ? (
                  <a
                    href={launcherPlayModUrl(mod.slug)}
                    className="inline-flex items-center gap-1 rounded-full bg-play px-3 py-1.5 text-xs font-bold text-play-foreground hover:brightness-110"
                  >
                    <Play className="size-3" /> Play {game.title}
                  </a>
                ) : (
                  <LauncherInstallButton
                    slug={mod.slug}
                    kind="install-mod"
                    label={isExternal ? "Open with launcher" : "Install mod"}
                    className="border-transparent bg-play px-3 py-1.5 text-xs text-play-foreground"
                  />
                )}
                <Link
                  href={`/mods/${mod.slug}`}
                  className="rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-bold"
                >
                  Details
                </Link>
              </>
            }
          />
        );
      })}
    </CatalogShelf>
  );
}

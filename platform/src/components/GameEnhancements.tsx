import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { codeRegistries } from "@/lib/integrations/registries";
import { playTogetherItems } from "@/lib/integrations/playTogether";
import { gameOptions, editionOptions } from "@/lib/publicFacts/readiness";
import { factsEnabled } from "@/lib/publicFacts";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Cloud, Cpu, Gamepad2, Globe, Laptop, MonitorCheck, Puzzle, Server, Sparkles, Users, Wrench, Joystick } from "lucide-react";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { deriveGameEnhancements, deriveEditionEnhancements, type EnhancementKey, type GameEnhancement } from "@/lib/launcherEnhancements";
import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";

export const ENHANCEMENT_ICONS: Record<EnhancementKey, LucideIcon> = {
  party: Users,
  dedicated_servers: Server,
  multiplayer_connect: Globe,
  cloud_saves: Cloud,
  launch_fixes: Wrench,
  graphics_wrapper: MonitorCheck,
  controller_profile: Joystick,
  controller_autoconfig: Gamepad2,
  runtime_setup: Cpu,
  mod_loader: Puzzle,
  mac_install: Laptop,
  graphics_options: MonitorCheck,
  hardware_defaults: Cpu,
  compatibility_preset: Laptop,
  game_options: Wrench,
};

/** Short chip labels for the hero, where the full titles are too long. */
const CHIP_LABELS: Record<EnhancementKey, string> = {
  party: "Party",
  dedicated_servers: "Dedicated servers",
  multiplayer_connect: "Online multiplayer",
  cloud_saves: "Cloud saves",
  launch_fixes: "Launch fixes",
  graphics_wrapper: "Graphics wrapper",
  controller_profile: "Controller profile",
  controller_autoconfig: "Auto controller setup",
  runtime_setup: "Runtimes included",
  mod_loader: "Mods kept working",
  mac_install: "Mac install",
  graphics_options: "Graphics options",
  hardware_defaults: "Hardware defaults",
  compatibility_preset: "Compatibility preset",
  game_options: "Optional tweaks",
};

export async function loadGameEnhancements(game: Game, editions: Edition[], edition?: Edition): Promise<GameEnhancement[]> {
  const coverage = await activatableControlProfileCoverage().catch(() => ({}) as Record<string, never>);
  if (edition) return deriveEditionEnhancements({ game, edition, controlProfiles: coverage[game.slug] ?? null });
  const enhancements = deriveGameEnhancements({
    game,
    editions,
    controlProfiles: (coverage as Record<string, { base: boolean; editionSlugs: string[] }>)[game.slug] ?? null,
  });
  if (!supportsMultiplayer(game)) return enhancements;
  // Specific edition and platform caveats are not covered by the general play panel.
  const covered = new Set(playTogetherItems(game.slug, codeRegistries).map(item => item.key));
  return enhancements.filter(item => {
    if (item.editions?.length || item.platforms?.length) return true;
    if (item.key === "party") return !covered.has("party");
    if (item.key === "dedicated_servers") return !covered.has("managed");
    if (item.key === "multiplayer_connect") return !covered.has("connect") && !covered.has("lan");
    return true;
  });
}

function qualifier(e: GameEnhancement): string | null {
  const parts: string[] = [];
  if (e.editions?.length) {
    parts.push(`${e.editions.join(", ")} edition${e.editions.length === 1 ? "" : "s"}`);
  }
  if (e.platforms?.length) parts.push(`${e.platforms.join(", ")} only`);
  return parts.length ? parts.join(" · ") : null;
}

/** Compact row for the hero. Links down to the full section. */
export async function GameEnhancementChips({ game, editions = [], edition, href = "#playbound-enhancements" }: { game: Game; editions?: Edition[]; edition?: Edition; href?: string }) {
  const list = await loadGameEnhancements(game, editions, edition);
  if (!list.length) return null;
  const compact = factsEnabled(game.slug) && (edition ? editionOptions(game, edition, editions) : gameOptions(game, editions)).ready;
  const visible = compact ? list.slice(0, 4) : list;
  return (
    <a
      href={href}
      className="pointer-events-auto mt-3 inline-flex flex-wrap items-center gap-1.5 text-xs"
      aria-label={`PlayBound launcher enhancements for ${game.title}: ${list.map((e) => e.title).join(", ")}`}
    >
      <span className="inline-flex items-center gap-1 font-bold text-primary">
        <Sparkles className="size-3.5" aria-hidden /> Better with PlayBound:
      </span>
      {visible.map((e) => {
        const Icon = ENHANCEMENT_ICONS[e.key];
        return (
          <span
            key={e.key}
            className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/70 px-2 py-0.5 font-semibold text-foreground backdrop-blur"
          >
            <Icon className="size-3 text-primary" aria-hidden /> {CHIP_LABELS[e.key]}
          </span>
        );
      })}
      {visible.length < list.length && <span className="font-semibold text-primary">+{list.length - visible.length} more</span>}
    </a>
  );
}

/** The full "what the launcher adds" block on the overview. */
export async function GameEnhancementsSection({ game, editions = [], edition }: { game: Game; editions?: Edition[]; edition?: Edition }) {
  const list = await loadGameEnhancements(game, editions, edition);
  if (!list.length) return null;
  return (
    <section
      id="playbound-enhancements"
      className="scroll-mt-24 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-6"
    >
      <p className="text-xs font-extrabold tracking-[0.18em] text-primary uppercase">Only on PlayBound</p>
      <h2 className="mt-1 text-xl font-extrabold tracking-tight">Better with the PlayBound launcher</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        What the free launcher adds to {edition?.name ?? game.title}, on top of installing it for you.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {list.map((e) => {
          const Icon = ENHANCEMENT_ICONS[e.key];
          const note = qualifier(e);
          return (
            <li key={e.key} className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold">{e.title}</h3>
                {note ? <p className="mt-0.5 text-[11px] font-semibold text-primary">{note}</p> : null}
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{e.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link
          href="/launcher"
          className="inline-flex items-center rounded-full bg-primary px-4 py-2 font-bold text-primary-foreground transition hover:opacity-90"
        >
          Get the free launcher
        </Link>
        <Link href="/launcher#enhancements" className="font-semibold text-primary hover:underline">
          See everything the launcher does →
        </Link>
      </div>
    </section>
  );
}

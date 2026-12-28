import { editionChoices } from "../../public/library-owned/editionChoices.mjs";
import { cache } from "react";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { codeRegistries } from "@/lib/integrations/registries";
import { combinePlayDetails, playTogetherItems } from "@/lib/integrations/playTogether";
import { gameOptions, editionOptions } from "@/lib/publicFacts/readiness";
import { factsEnabled } from "@/lib/publicFacts";
import Link from "next/link";
import type { IconType } from "@/components/icons";
import { PerkPulse, PerkCloud, Cpu, PerkPad, Globe, Laptop, MonitorCheck, Puzzle, PerkServer, Sparkles, Users, Wrench, PerkMac } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { deriveGameEnhancements, deriveEditionEnhancements, type EnhancementKey, type GameEnhancement } from "@/lib/launcherEnhancements";
import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";

export const ENHANCEMENT_ICONS: Record<EnhancementKey, IconType> = {
  party: Users,
  dedicated_servers: PerkServer,
  multiplayer_connect: Globe,
  pulse: PerkPulse,
  cloud_saves: PerkCloud,
  launch_fixes: Wrench,
  graphics_wrapper: MonitorCheck,
  controller_profile: PerkPad,
  controller_autoconfig: PerkPad,
  runtime_setup: Cpu,
  mod_loader: Puzzle,
  mac_install: PerkMac,
  graphics_options: MonitorCheck,
  hardware_defaults: Cpu,
  compatibility_preset: Laptop,
  game_options: Wrench,
};

/** Short chip labels for the hero, where the full titles are too long. */
export const CHIP_LABELS: Record<EnhancementKey, string> = {
  party: "Party play",
  dedicated_servers: "Dedicated servers",
  multiplayer_connect: "Online multiplayer",
  pulse: "PlayBound Pulse",
  cloud_saves: "Cloud saves",
  launch_fixes: "Launch fixes",
  graphics_wrapper: "Graphics wrapper",
  controller_profile: "Controls",
  controller_autoconfig: "Controls",
  runtime_setup: "Runtimes included",
  mod_loader: "Mods kept working",
  mac_install: "Mac install",
  graphics_options: "Graphics options",
  hardware_defaults: "Hardware defaults",
  compatibility_preset: "Compatibility preset",
  game_options: "Optional tweaks",
};

export const gamePresentation = cache(async (game: Game, editions: Edition[]) => {
  const coverage = await activatableControlProfileCoverage().catch(() => ({}) as Record<string, never>);
  const enhancements = deriveGameEnhancements({
    game,
    editions,
    controlProfiles: coverage[game.slug] ?? null,
  });
  const items = game.partyLaunchable || supportsMultiplayer(game)
    ? playTogetherItems(game.slug, codeRegistries, { maxPlayers: game.maxPlayers, partyLaunchable: game.partyLaunchable }) : [];
  return combinePlayDetails(items, enhancements, game.maxPlayers);
});

export async function loadGameEnhancements(game: Game, editions: Edition[], edition?: Edition): Promise<GameEnhancement[]> {
  if (!edition) return (await gamePresentation(game, editions)).enhancements;
  const coverage = await activatableControlProfileCoverage().catch(() => ({}) as Record<string, never>);
  return deriveEditionEnhancements({ game, edition, controlProfiles: coverage[game.slug] ?? null });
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
  const choices = editionChoices(editions.length ? editions : edition ? [edition] : [], edition?.slug || "official");
  if (!list.length && !choices.length) return null;
  return (
    <section id="playbound-enhancements" className="game-panel game-launcher">
      <h2>Enhanced by PlayBound</h2>
      {choices.map(item => <div key={item.alternate} className="mb-4">
        <h3>{item.label}</h3>
        <p>{item.detail}</p>
        <Link className="game-tool" href={"/games/"+game.slug+(item.target === "official" ? "" : "/editions/"+item.target)}
          >{item.target === "official" ? "View original" : "View edition"}</Link>
      </div>)}
      <div className="desk-benefits">
        {list.slice(0, 5).map(e => {
          const Icon = ENHANCEMENT_ICONS[e.key];
          return <a key={e.key} href={"#benefit-"+e.key} title={e.title}><Icon aria-hidden />{CHIP_LABELS[e.key]}</a>;
        })}
      </div>
      <details className="desk-benefit-info"><summary>How it works</summary>
      <ul className="game-perks">
        {list.map((e) => {
          const Icon = ENHANCEMENT_ICONS[e.key];
          const note = qualifier(e);
          return (
            <li key={e.key} id={"benefit-"+e.key}>
              <Icon aria-hidden />
              <div>
                <h3>{e.title}</h3>
                {note ? <p className="game-perk-note">{note}</p> : null}
                <p className="whitespace-pre-line">
                  {e.detail}
                  {e.key === "pulse" && (
                    <> <Link href="/pulse" className="font-semibold text-primary underline underline-offset-2">How Pulse works</Link></>
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="game-links">
        <Link href="/launcher" className="game-tool game-tool-main">Get the free launcher</Link>
        <Link href="/launcher#enhancements" className="game-tool">See everything it does</Link>
      </div>
      </details>
    </section>
  );
}

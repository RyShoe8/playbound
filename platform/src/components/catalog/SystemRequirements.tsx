import { systemSections } from "@/lib/hardware/display";
import { Suspense } from "react";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { hardwareFacts } from "@/lib/publicFacts/details";

function combine(description?: string, specs?: string) {
  const text = description?.trim();
  if (!text) return specs;
  if (!specs || systemSections(text).length) return text;
  // The authored listing owns any spec it names. Device estimates fill gaps
  // only, even when they use different units or round a requirement differently.
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const existing = " " + normalize(text) + " ";
  const extra = specs.split(" · ").filter(part => {
    if (existing.includes(" " + normalize(part) + " ")) return false;
    if (/ [MG]B RAM$/.test(part)) return !/\b(ram|system memory)\b/i.test(text);
    if (/ [MG]B of video memory$/.test(part)) return !/\b(vram|video memory)\b/i.test(text);
    if (/ [MG]B of free space$/.test(part)) return !/\b(storage|disk|drive|free space|available space|hdd|ssd)\b/i.test(text);
    if (/\b(cpu|processor|cores?)\b/i.test(part)) return !/\b(cpu|processor|cores?|ghz)\b/i.test(text);
    if (/\b(gpu|graphics card)\b/i.test(part)) return !/\b(gpu|graphics card|video card)\b/i.test(text);
    if (/\b(GTX|RTX|RX|Radeon|GeForce|Intel HD)\b/i.test(part) && /\b(GTX|RTX|RX|Radeon|GeForce|Intel HD)\b/i.test(text)) return false;
    return true;
  });
  return [text, ...extra].join(" · ");
}

function RequirementText({ value }: { value: string }) {
  const perSystem = systemSections(value);
  return (perSystem.length ? perSystem : [{os:"all", text:value}]).map(({os, text}) => {
    const lines = text.split(/,\s+(?!\d{3}\b)/);
    return <div key={os} className="mt-3 border-t border-border pt-3 first:mt-0 first:border-0 first:pt-0">
      {lines.length < 3 ? text : <>
        <p className="font-semibold text-foreground">{lines[0]}</p>
        <ul className="mt-1 list-disc space-y-1 pl-4 marker:text-primary">
          {lines.slice(1).map((line,i) => <li key={i}>{line}</li>)}
        </ul>
      </>}
    </div>;
  });
}

export function SystemRequirements({ game, edition, showDetails }: {
  game: Game;
  edition?: Edition;
  showDetails: boolean;
}) {
  const facts = new Map(showDetails ? hardwareFacts({ game, edition }) : []);
  const listed = edition?.requirements;
  const base = edition && externalPrerequisite(edition) ? undefined : game.systemRequirements;
  const levels = [
    { label: "Minimum", own: listed?.min, fallback: base?.min },
    { label: "Recommended", own: listed?.recommended, fallback: base?.recommended },
  ].map(({ label, own, fallback }) => {
    const inherited = !!edition && !own?.trim() && !!fallback?.trim();
    return { label, inherited, value: combine(own?.trim() || fallback, facts.get(label)) };
  }).filter(row => row.value);
  const inherited = levels.filter(level => level.inherited);
  const sources = facts.get("Sources");
  const target = facts.get("Performance target");
  return (
    <section id="system-requirements" className="scroll-mt-24 space-y-4">
      <Suspense fallback={null}>
        <GameHardwareCompatibility gameSlug={game.slug} editionSlug={edition?.slug} />
      </Suspense>
      {(levels.length > 0 || target || sources) && (
        <details className="game-panel game-specs">
          <summary>System requirements</summary>
          {levels.length > 0 && <dl className="grid gap-3">
            {levels.map(({ label, value }) => (
              <div key={label} className="min-w-0 rounded-xl border border-border bg-card p-4 only:col-span-full">
                <dt className="font-semibold">{label}</dt>
                <dd className="mt-2 text-sm leading-relaxed [overflow-wrap:anywhere]">
                  <RequirementText value={value!} />
                </dd>
              </div>
            ))}
          </dl>}
          {inherited.length > 0 && <p className="text-xs text-muted-foreground">
            Base game requirements from {game.title} · {inherited.map(level => level.label.toLowerCase()).join(" and ")}
          </p>}
          {target && <p className="text-sm">Performance target · {target}</p>}
          {sources && <details id="hardware-evidence" className="text-sm text-muted-foreground">
            <summary className="cursor-pointer font-medium">Where these numbers come from</summary>
            <p className="mt-2">{sources}</p>
            <p>Your settings, game version and hardware can all affect how smoothly the game runs.</p>
          </details>}
        </details>
      )}
    </section>
  );
}

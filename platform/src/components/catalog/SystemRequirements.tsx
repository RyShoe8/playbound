import { Suspense } from "react";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { hardwareFacts } from "@/lib/publicFacts/details";

function combine(description?: string, specs?: string) {
  const text = description?.trim();
  if (!text) return specs;
  if (!specs) return text;
  // The authored listing owns any spec it names. Device estimates fill gaps
  // only, even when they use different units or round a requirement differently.
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const existing = " " + normalize(text) + " ";
  const extra = specs.split(" · ").filter(part => {
    if (existing.includes(" " + normalize(part) + " ")) return false;
    if (/ MB RAM$/.test(part)) return !/\b(ram|system memory)\b/i.test(text);
    if (/ MB VRAM$/.test(part)) return !/\b(vram|video memory)\b/i.test(text);
    if (/ MB storage$/.test(part)) return !/\b(storage|disk|drive|free space|available space|hdd|ssd)\b/i.test(text);
    if (/\b(cpu|processor|cores?)\b/i.test(part)) return !/\b(cpu|processor|cores?|ghz)\b/i.test(text);
    if (/\b(gpu|graphics card)\b/i.test(part)) return !/\b(gpu|graphics card|video card)\b/i.test(text);
    return true;
  });
  return [text, ...extra].join(" · ");
}

export function SystemRequirements({ game, edition, showDetails }: {
  game: Game;
  edition?: Edition;
  showDetails: boolean;
}) {
  const facts = new Map(showDetails ? hardwareFacts({ game, edition }) : []);
  const listed = edition?.requirements;
  const base = game.systemRequirements;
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
      <h2 className="text-lg font-bold">System requirements</h2>
      {levels.length > 0 && <dl className="grid gap-4 sm:grid-cols-2">
        {levels.map(({ label, value }) => (
          <div key={label} className="min-w-0 rounded-xl border border-border bg-card p-4 only:col-span-full">
            <dt className="font-semibold">{label}</dt>
            <dd className="mt-2 text-sm leading-relaxed [overflow-wrap:anywhere]">
              {value}
            </dd>
          </div>
        ))}
      </dl>}
      {inherited.length > 0 && <p className="text-xs text-muted-foreground">
        Base listing from {game.title} · {inherited.map(level => level.label.toLowerCase()).join(" and ")}
      </p>}
      {target && <p className="text-sm">Performance target · {target}</p>}
      <Suspense fallback={null}>
        <GameHardwareCompatibility gameSlug={game.slug} editionSlug={edition?.slug} />
      </Suspense>
      {sources && <details id="hardware-evidence" className="text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium">Sources and assumptions</summary>
        <p className="mt-2">{sources}</p>
        <p>Hardware estimates use the combined requirements. Performance varies by build, settings and device.</p>
      </details>}
    </section>
  );
}

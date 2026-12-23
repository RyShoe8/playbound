import { getOfficialPartySteps } from "@/lib/multiplayer/adapters";
import { hardwareFacts } from "@/lib/publicFacts/details";
import { guideHref } from "@/lib/publicFacts/guides";
import Link from "next/link";
import { ArrowUpRight, Layers, Settings2 } from "@/components/icons";
import type { ReactNode } from "react";
import type { Edition } from "@/lib/editionTypes";
import type { Game } from "@/lib/data/types";
import type { CatalogModPublic } from "@/lib/mods";
import { editionPagePath } from "@/lib/editionRedirects";
import { isBrowserGame } from "@/lib/gameLaunch";
import { gameOptions, editionOptions, modOptions } from "@/lib/publicFacts/readiness";
import { editionForMod, saveContents, saveDirections, technicalFacts } from "@/lib/publicFacts";
import { EditionComparison } from "./EditionComparison";
import { FactInteractions } from "./FactInteractions";

const panel = "min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-card";
const link = "inline-flex min-h-10 items-center gap-1 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:border-primary/60 hover:text-primary focus-visible:outline-2";
const heading = "text-lg font-bold tracking-tight";
const muted = "text-sm leading-relaxed text-muted-foreground";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid gap-1 py-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
    <dt className="font-medium text-muted-foreground">{label}</dt>
    <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}

function Evidence() {
  return <Link data-fact="standards" href="/standards#catalog-evidence" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-primary">
    How we check game details <ArrowUpRight className="size-3" aria-hidden />
  </Link>;
}

function Hardware({ facts }: { facts: ReturnType<typeof hardwareFacts> }) {
  if (!facts.length) return null;
  return <details className="border-t border-border px-5" id="hardware-evidence">
    <summary className="cursor-pointer py-4 text-sm font-semibold">What does my computer need?</summary>
    <dl>{facts.filter(([key, value]) => key !== "Recommended" || !facts.some(([k, v]) => k === "Minimum" && v === value)).map(([label,value]) => <Fact key={label} label={label}>{value}</Fact>)}</dl>
    <p className={muted + " pb-4"}>These requirements cover the game and any extras listed here. Your frame rate depends on your computer, settings and game version.</p>
  </details>;
}

function Setup({ game, edition }: { game: Game; edition?: Edition }) {
  const { saves, setup } = technicalFacts(game, edition);
  if (!saves.length && !setup.length) return null;
  return <div className="divide-y divide-border border-t border-border">
    {saves.length > 0 && <details id="save-locations" className="scroll-mt-24 px-5">
      <summary className="cursor-pointer py-4 text-sm font-semibold">Where are my {edition?.name ?? game.title} saves?</summary>
      <p className={muted}>Close the game before you copy your saves. Here’s where PlayBound looks for them.</p>
      <dl className="divide-y divide-border">
        {saves.map(s => <Fact key={s.system} label={s.system}>
          {s.selection && <p>{s.selection}</p>}
          {s.paths.map((path, i) => <p key={i} className="mb-1">{saveDirections(path)}</p>)}
          {s.filtered && <p className={muted}>{saveContents(s.included)}</p>}
        </Fact>)}
      </dl>
      <p className={muted + " pb-4"}>Switching editions? Keep a spare copy. Your new edition might not read your old saves.</p>
    </details>}
    {setup.length > 0 && <details id="launch-fixes" className="scroll-mt-24 px-5">
      <summary className="cursor-pointer py-4 text-sm font-semibold">Trouble starting the game or getting the picture right?</summary>
      <dl className="divide-y divide-border">{setup.map((s, i) => <Fact key={i} label={s.system}>{s.detail}</Fact>)}</dl>
    </details>}
  </div>;
}

export function GameDecision({ game, editions }: { game: Game; editions: Edition[] }) {
  const { ready, rows: allRows, matrix, audience, controls, online } = gameOptions(game, editions);
  // The feature grid owns play modes and the hero owns purchase prerequisites.
  const rows = allRows.filter(([key]) => key !== "Play modes");
  if (!ready) return null;
  const browser = isBrowserGame(game);
  return <FactInteractions gameSlug={game.slug} surface="game">
    <section id="play-options" className={panel}>
      <div className="space-y-3 p-5">
        <h2 className={heading + " flex items-center gap-2"}><Settings2 aria-hidden className="size-5 shrink-0 text-primary" />Before you play {game.title}</h2>
        {rows.length > 0 && <dl className="divide-y divide-border">{rows.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}</dl>}
        {online && <div className="text-sm leading-relaxed"><h3 className="font-semibold">How do we join the same game?</h3><p>{online}</p></div>}
        <div className="flex flex-wrap gap-2">
          <Link data-fact="install" className={link} href={guideHref(game, "install")}>{browser ? "How to play" : "Installation steps"}</Link>
          {audience && <a data-fact="audience" className={link} href="#player-fit">Who it’s for</a>}
          {controls && <Link data-fact="controls" className={link} href={guideHref(game, "controls")}>Controls</Link>}
          {game.systemRequirements?.min && <a data-fact="requirements" className={link} href="#system-requirements">System requirements</a>}
          {online && <Link data-fact="multiplayer" className={link} href={`/friends?game=${encodeURIComponent(game.slug)}`}>Start a party</Link>}
        </div>
      </div>
      {matrix && <details id="edition-comparison" className="scroll-mt-24 border-t border-border">
        <summary className="cursor-pointer px-5 py-4 font-semibold">Compare {matrix.choices.length} versions of {game.title}</summary>
        <EditionComparison title={game.title} names={matrix.choices.map(({ name, href }) => ({ name, href }))} rows={matrix.rows} />
      </details>}
      <Setup game={game} />
      <div className="border-t border-border px-5 py-3"><Evidence /></div>
    </section>
  </FactInteractions>;
}

export function EditionDecision({ game, edition, siblings }: { game: Game; edition: Edition; siblings: Edition[] }) {
  const { ready, rows: allRows, facts, compare, reference } = editionOptions(game, edition, siblings);
  // The full feature and audience lists are immediately above this panel.
  const rows = allRows.filter(([key]) => !["Features", "Best for", "Less suited to"].includes(key));
  if (!ready) return null;
  const partySteps = edition.features?.some(f => /multiplayer|co-?op/i.test(f)) ? getOfficialPartySteps(game.slug, null, edition.slug) : [];
  const original = compare?.choices.slice(1).find(c => c.href === "/games/" + game.slug);
  const differences = original ? ["Original game", "Version", "Platforms", "Controller support", "Languages"]
    .filter(key => facts[key] && original.facts[key] && facts[key] !== original.facts[key]) : [];
  return <FactInteractions gameSlug={game.slug} surface="edition" entitySlug={edition.slug}>
    <section id="edition-requirements" className={panel}>
      <div className="px-5 pt-5">
        <h2 className={heading}>Before you play {edition.name}</h2>
        <dl className="mt-2 divide-y divide-border">
          {rows.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
        </dl>
      </div>
      {partySteps.length > 0 && <div className="space-y-2 px-5 py-4 text-sm leading-relaxed">
        <h3 className="font-semibold">How do we join the same game?</h3>
        <ol className="list-decimal space-y-1 pl-5">{partySteps.map((step,i) => <li key={i}>{step}</li>)}</ol>
      </div>}
      {original && differences.length > 0 && <details id="original-differences" className="border-t border-border px-5">
        <summary className="cursor-pointer py-4 font-semibold">What changes from the original?</summary>
        <dl>{differences.map(key => <Fact key={key} label={key}>
          Original · {original.facts[key]}
        </Fact>)}</dl>
      </details>}
      <Setup game={game} edition={edition} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
        {reference && <a href={reference.href} className={link} data-fact="documentation">{reference.label}<ArrowUpRight aria-hidden className="size-4" /></a>}
        {compare && <Link data-fact="compare" className={link} href={`/games/${game.slug}#edition-comparison`}><Layers className="size-4" aria-hidden /> Compare editions</Link>}
        <Evidence />
      </div>
    </section>
  </FactInteractions>;
}

export function ModDecision({ mod, game, editions }: { mod: CatalogModPublic; game: Game; editions: Edition[] }) {
  const edition = editionForMod(mod, game, editions);
  const { ready, rows: allRows } = modOptions(mod, game, edition);
  const hardware = hardwareFacts({ game, edition, mod });
  const rows = hardware.some(([key]) => key === "Minimum")
    ? allRows.filter(([key]) => !["Free space for the mod", "Memory for the mod", "Video memory for the mod", "Processor", "Graphics card", "Graphics software"].includes(key))
    : allRows;
  if (!ready) return null;
  return <FactInteractions gameSlug={game.slug} surface="mod" entitySlug={mod.slug}>
    <section id="mod-requirements" className={panel + " p-5"}>
      <h2 className={heading}>What do I need for {mod.title}?</h2>
      <dl className="mt-2 divide-y divide-border">
        <Fact label="Game"><Link data-fact="parent" className="font-semibold text-primary hover:underline" href={`/games/${game.slug}`}>{game.title}</Link></Fact>
        {mod.editionSlug && <Fact label="Required edition">{edition ?
          <Link data-fact="edition" className="font-semibold text-primary hover:underline" href={editionPagePath(game.slug, edition)}>{edition.name}</Link> :
          "This mod needs a specific edition. Ask the creator which one to install."}</Fact>}
        {rows.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
      </dl>
      <Hardware facts={hardware} />
      <Evidence />
    </section>
  </FactInteractions>;
}

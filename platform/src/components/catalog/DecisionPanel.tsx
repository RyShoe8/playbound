import { hardwareFacts, multiplayerFacts } from "@/lib/publicFacts/details";
import type { Subject } from "@/lib/publicFacts/context";
import { guideHref } from "@/lib/publicFacts/guides";
import Link from "next/link";
import { ArrowUpRight, Layers, Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Edition } from "@/lib/editionTypes";
import type { Game } from "@/lib/data/types";
import type { CatalogModPublic } from "@/lib/mods";
import { isBaseGameRequirement } from "@/lib/access/resolver";
import { needsPcDisc } from "@/lib/access/discOnly";
import { hasControls } from "@/lib/controls/types";
import { editionPagePath } from "@/lib/editionRedirects";
import { isBrowserGame } from "@/lib/gameLaunch";
import { MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import { comparison, editionFacts, editionForMod, modFacts, technicalFacts } from "@/lib/publicFacts";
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
    How PlayBound checks these details <ArrowUpRight className="size-3" aria-hidden />
  </Link>;
}

function Hardware(subject: Subject) {
  const facts = hardwareFacts(subject);
  if (!facts.length) return null;
  return <details className="border-t border-border px-5" id="hardware-evidence">
    <summary className="cursor-pointer py-4 text-sm font-semibold">Hardware requirements and sources</summary>
    <dl>{facts.map(([label,value]) => <Fact key={label} label={label}>{value}</Fact>)}</dl>
    <p className={muted + " pb-4"}>Requirements combine the listed minimums. A performance target describes a goal. Frame rates can vary by build, settings and device.</p>
  </details>;
}

function Setup({ game, edition }: { game: Game; edition?: Edition }) {
  const { saves, setup } = technicalFacts(game, edition);
  if (!saves.length && !setup.length) return null;
  return <div className="divide-y divide-border border-t border-border">
    {saves.length > 0 && <details id="save-locations" className="scroll-mt-24 px-5">
      <summary className="cursor-pointer py-4 text-sm font-semibold">Where does {edition?.name ?? game.title} store saves?</summary>
      <p className={muted}>These locations come from launcher settings. Braces refer to the game or executable folder. Names between percent signs stand for system folders.</p>
      <dl className="divide-y divide-border">
        {saves.map(s => <Fact key={s.system} label={s.system}>
          {s.selection && <p>{s.selection}</p>}
          {s.paths.map((path, i) => <code key={i} className="mb-1 block rounded-md bg-muted px-2 py-1 text-xs">{path}</code>)}
          {s.filtered && <span className={muted}>{s.included?.length ? "Included files and folders · " + s.included.join(", ") : "Only selected files or folders are included."}</span>}
        </Fact>)}
      </dl>
      <p className={muted + " pb-4"}>Close the game before copying files. Keep a separate backup before switching editions. Save locations alone do not establish cross-edition compatibility.</p>
    </details>}
    {setup.length > 0 && <details id="launch-fixes" className="scroll-mt-24 px-5">
      <summary className="cursor-pointer py-4 text-sm font-semibold">Graphics and compatibility settings</summary>
      <p className={muted}>These settings come from the launcher configuration. Your runtime and hardware can affect the result.</p>
      {(edition?.version || (!edition && game.launcherInstall?.versionLabel)) &&
        <p className={muted}>Listed build · {edition?.version || game.launcherInstall?.versionLabel}</p>}
      <dl className="divide-y divide-border">{setup.map((s, i) => <Fact key={i} label={s.system}>{s.detail}</Fact>)}</dl>
    </details>}
  </div>;
}

export function GameDecision({ game, editions }: { game: Game; editions: Edition[] }) {
  const matrix = comparison(game, editions);
  const disc = needsPcDisc(game.slug);
  const ownership = disc ? "The original PC disc is required for the base game." :
    isBaseGameRequirement(game.access) ? "You need your own copy of the base game or its original files." : null;
  const controls = hasControls(game.controls) || (game.controls?.unlistedControllerSource && game.controls.notes?.trim());
  const online = Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug);
  const browser = isBrowserGame(game);
  const tech = technicalFacts(game);
  if (!hardwareFacts({ game }).length && !ownership && !matrix && !controls && !online && !tech.saves.length && !tech.setup.length) return null;
  return <FactInteractions gameSlug={game.slug} surface="game">
    <section id="play-options" className={panel}>
      <div className="space-y-3 p-5">
        <h2 className={heading + " flex items-center gap-2"}><Settings2 aria-hidden className="size-5 shrink-0 text-primary" />Playing {game.title}</h2>
        {online && <p className={muted}>{multiplayerFacts({ game })}</p>}
        {ownership && <p className="text-sm font-medium">{ownership}</p>}
        <div className="flex flex-wrap gap-2">
          <Link data-fact="install" className={link} href={guideHref(game, "install")}>{browser ? "How to play" : "Installation steps"}</Link>
          {controls && <Link data-fact="controls" className={link} href={guideHref(game, "controls")}>Controls</Link>}
          {game.systemRequirements?.min && <a data-fact="requirements" className={link} href="#system-requirements">System requirements</a>}
          {online && <Link data-fact="multiplayer" className={link} href={`/play-with-friends/${game.slug}`}>Play with friends</Link>}
        </div>
      </div>
      {matrix && <details id="edition-comparison" open={matrix.choices.length <= 3} className="scroll-mt-24 border-t border-border">
        <summary className="cursor-pointer px-5 py-4 font-semibold">Compare {matrix.choices.length} versions of {game.title}</summary>
        <EditionComparison title={game.title} names={matrix.choices.map(({ name, href }) => ({ name, href }))} rows={matrix.rows} />
      </details>}
      <Hardware game={game} />
      <Setup game={game} />
      <div className="border-t border-border px-5 py-3"><Evidence /></div>
    </section>
  </FactInteractions>;
}

export function EditionDecision({ game, edition, siblings }: { game: Game; edition: Edition; siblings: Edition[] }) {
  const { facts } = editionFacts(game, edition);
  const compare = comparison(game, [edition, ...siblings]);
  const original = compare?.choices.slice(1).find(c => c.href === "/games/" + game.slug);
  const differences = original ? ["Base files", "Version", "Platforms", "Controller support", "Languages"]
    .filter(key => facts[key] && original.facts[key] && facts[key] !== original.facts[key]) : [];
  return <FactInteractions gameSlug={game.slug} surface="edition" entitySlug={edition.slug}>
    <section id="edition-requirements" className={panel}>
      <div className="px-5 pt-5">
        <h2 className={heading}>Before you play {edition.name}</h2>
        <dl className="mt-2 divide-y divide-border">
          {["Best for", "Less suited to", "Base files", "Installation", "Platforms"].map(label =>
            facts[label] && <Fact key={label} label={label}>{facts[label]}</Fact>)}
        </dl>
      </div>
      {original && differences.length > 0 && <details id="original-differences" className="border-t border-border px-5">
        <summary className="cursor-pointer py-4 font-semibold">What changes from the original?</summary>
        <dl>{differences.map(key => <Fact key={key} label={key}>
          <span className="block text-muted-foreground">Original · {original.facts[key]}</span>
          {edition.name} · {facts[key]}
        </Fact>)}</dl>
      </details>}
      <Hardware game={game} edition={edition} />
      <Setup game={game} edition={edition} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
        {compare && <Link data-fact="compare" className={link} href={`/games/${game.slug}#edition-comparison`}><Layers className="size-4" aria-hidden /> Compare editions</Link>}
        <Evidence />
      </div>
    </section>
  </FactInteractions>;
}

export function ModDecision({ mod, game, editions }: { mod: CatalogModPublic; game: Game; editions: Edition[] }) {
  const edition = editionForMod(mod, game, editions);
  return <FactInteractions gameSlug={game.slug} surface="mod" entitySlug={mod.slug}>
    <section id="mod-requirements" className={panel + " p-5"}>
      <h2 className={heading}>What do I need for {mod.title}?</h2>
      <dl className="mt-2 divide-y divide-border">
        <Fact label="Game"><Link data-fact="parent" className="font-semibold text-primary hover:underline" href={`/games/${game.slug}`}>{game.title}</Link></Fact>
        {mod.editionSlug && <Fact label="Required edition">{edition ?
          <Link data-fact="edition" className="font-semibold text-primary hover:underline" href={editionPagePath(game.slug, edition)}>{edition.name}</Link> :
          "This listing targets a specific edition. Check with the author before installing."}</Fact>}
        {modFacts(mod).map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
      </dl>
      <Hardware game={game} edition={edition} mod={mod} />
      <Evidence />
    </section>
  </FactInteractions>;
}

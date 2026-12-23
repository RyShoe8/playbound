import { editionFacts } from "@/lib/publicFacts";
import { releaseSummary } from "@/lib/publicFacts/details";
import Link from "next/link";
import { editionPagePath } from "@/lib/editionRedirects";
import { topics, kinds, type PublicEvidence } from "@/lib/publicFacts/evidence";
import { answersFor, type Subject } from "@/lib/publicFacts/store";
import { FactInteractions } from "./FactInteractions";

export function Answer({ item, full = false }: { item: PublicEvidence; full?: boolean }) {
  const { scope, details } = item;
  const { history, cadence } = releaseSummary(item);
  const steps = <ol className="list-decimal space-y-3 pl-5">{details.map((s, i) => <li key={i}>{s}</li>)}</ol>;
  return <div className="space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
    {item.audience && <p className="font-bold">Best for {item.audience}</p>}
    <p className="font-medium">{item.answer}</p>
    {item.baseVersion && <p>You’ll need version {item.baseVersion} of the original game.</p>}
    {!!item.requires?.length && <div><strong>Load before this mod, in order</strong>
      <ol className="list-decimal pl-5">{item.requires.map(slug => <li key={slug}>
        <Link data-fact="dependency" className="underline" href={"/mods/" + slug}>{slug}</Link></li>)}</ol></div>}
    {!!item.conflicts?.length && <div><strong>Do not combine with</strong>
      {item.conflicts.map(slug => <Link key={slug} data-fact="conflict" className="ml-2 underline" href={"/mods/" + slug}>{slug}</Link>)}</div>}
    {item.removal && <p><strong>Before removing</strong> · {item.removal}</p>}
    {item.restore && <div><p>What the backup leaves out · {item.restore.excluded}</p><p>What happened when we restored it · {item.restore.result}</p></div>}
    {item.archive && <div className="rounded-md bg-muted p-3">
      <p>{item.archive.name} · SHA-256</p><code className="break-all text-xs">{item.archive.sha256}</code>
      <p>Use this code to check that you downloaded the right file for {scope.platform}, version {item.version}.</p>
    </div>}
    {!!history.length && <div><ul>{history.map(r => <li key={r.version}>
      <time dateTime={r.date}>{r.date}</time> · <a data-fact="release" className="underline" href={r.source}>{r.version}</a></li>)}</ul>
      {cadence && <p>{cadence}</p>}</div>}
    <p className="text-muted-foreground">{item.limitations}</p>
    {full ? steps : item.guide ?
      <Link data-fact="guide" href={`/games/${scope.game}/${scope.topic}`} className="font-semibold text-primary underline">Read the full guide</Link>
      : details.length > 0 && <details><summary data-fact={scope.topic} className="cursor-pointer py-2">Details</summary>{steps}</details>}
    <footer className="text-xs leading-6 text-muted-foreground">
      {kinds[item.kind]} · {scope.platform}{item.version && ` · Build ${item.version}`} · Checked {item.observed}<br />
      <a data-fact="source" href={item.source} className="underline">{item.sourceLabel}</a> · <Link href="/report-bug" className="underline">Report a correction</Link>
    </footer>
  </div>;
}

export async function ReviewedAnswers(subject: Subject) {
  const items = await answersFor(subject);
  if (!items.length) return null;
  const { game, mod, edition, editions } = subject;
  return <FactInteractions section="answers" gameSlug={game.slug} surface={items[0].scope.entity} entitySlug={mod?.slug ?? edition?.slug}>
    <section aria-label="Questions about the game" className="divide-y divide-border rounded-2xl border border-border bg-card px-5">
      {items.sort((a,b) => Number(!!b.recommendedEdition) - Number(!!a.recommendedEdition)).map(item => {
        const { platform, topic } = item.scope;
        const id = `answer-${topic}-${platform.toLowerCase()}`;
        const choice = editions?.find(e => e.slug === item.recommendedEdition);
        const ownership = choice && editionFacts(game, choice).facts["Base files"];
        return choice ? <div key={id} id={id} className="scroll-mt-32 space-y-2 py-4">
          <h2 className="font-bold">{topics[topic]}{platform !== "All" && " · " + platform} · <Link data-fact="recommended" className="text-primary underline" href={editionPagePath(game.slug, choice)}>{choice.name}</Link></h2>
          {ownership && <p className="text-sm text-muted-foreground">{ownership}</p>}
          <Answer item={item} />
          <Link data-fact="alternatives" className="text-sm underline" href={`/games/${game.slug}?tab=editions`}>See all editions</Link>
        </div> : <details key={id} id={id} className="scroll-mt-32 open:pb-4">
          <summary data-fact={topic} className="cursor-pointer py-4 font-semibold">{topics[topic]}{platform !== "All" && ` · ${platform}`}</summary>
          <Answer item={item} />
        </details>;
      })}
    </section>
  </FactInteractions>;
}

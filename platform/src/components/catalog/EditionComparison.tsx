"use client";

import Link from "next/link";
import { useState } from "react";

type Props = {
  title: string;
  names: { name: string; href: string }[];
  rows: { label: string; values: string[] }[];
};

/** Keep the complete table in server HTML, even when the narrow layout shows a pair. */
export function EditionComparison({ title, names, rows }: Props) {
  const [pair, setPair] = useState([0, 1]);
  const selected = rows.filter(row => row.values[pair[0]] !== row.values[pair[1]]);
  return <>
    <div className="hidden px-5 pb-3 max-sm:block">
      {names.length > 2 && <div className="grid grid-cols-2 gap-3">
        {pair.map((index, side) => (
          <label key={side} className="min-w-0 text-xs text-muted-foreground">
            {side ? "Compare with" : "First edition"}
            <select value={index} className="mt-1 block h-11 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
              onChange={event => {
                const next = [...pair];
                next[side] = Number(event.target.value);
                setPair(next);
              }}>
              {names.map((entry, i) => <option value={i} key={entry.href} disabled={i === pair[1-side]}>{entry.name}</option>)}
            </select>
          </label>
        ))}
      </div>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        {pair.map(i => <Link key={i} data-fact="edition" href={names[i].href} className="text-sm font-bold text-primary [overflow-wrap:anywhere]">{names[i].name} ↗</Link>)}
      </div>
      <dl aria-live="polite" className="mt-2 divide-y divide-border">
        {selected.map(row => <div key={row.label} className="grid grid-cols-2 gap-x-3 gap-y-1 py-3">
          <dt className="col-span-2 text-xs font-semibold text-muted-foreground">{row.label}</dt>
          {pair.map(i => <dd key={i} className="text-sm leading-relaxed [overflow-wrap:anywhere]">
            <span className="sr-only">{names[i].name}: </span>{row.values[i]}
          </dd>)}
        </div>)}
      </dl>
      {!selected.length && <p className="text-sm">No differences listed for this pair.</p>}
    </div>
    <div className="overflow-x-auto max-sm:hidden" role="region" aria-label="Edition differences" tabIndex={0}>
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">Differences between active versions of {title}</caption>
        <thead><tr className="bg-primary/5">
          <th className="sticky left-0 bg-card px-4 py-3 text-xs text-muted-foreground" scope="col">Version</th>
          {names.map(c => <th className="min-w-48 max-w-64 p-3 align-top [overflow-wrap:anywhere]" scope="col" key={c.href}>
            <Link data-fact="edition" className="text-primary underline-offset-4 hover:underline" href={c.href}>{c.name}</Link>
          </th>)}
        </tr></thead>
        <tbody>{rows.map(row => <tr className="border-t border-border" key={row.label}>
          <th scope="row" className="sticky left-0 w-28 bg-card px-4 py-3 align-top text-xs font-medium text-muted-foreground">{row.label}</th>
          {row.values.map((v, i) => <td className="max-w-64 p-3 align-top [overflow-wrap:anywhere]" key={i}>{v}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="px-5 py-3 text-xs text-muted-foreground">Only differences are shown. “Not listed” means the catalog has no entry for that detail.</p>
  </>;
}

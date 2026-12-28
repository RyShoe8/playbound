import { ChevronDown } from "@/components/icons";
import { completionTimes } from "@/lib/completionTimes";

export function CompletionTimes({ gameSlug, editionSlug }: { gameSlug: string; editionSlug?: string }) {
  const times = completionTimes(gameSlug, editionSlug);
  if (!times) return null;
  const first = times.rows[0];
  const longest = Math.max(...times.rows.map(row => row.hours));
  return <details className="pb-beat">
    <summary><span>How long to beat</span>
      <em>{first.duration} {first.label === "Main story" ? "story" : first.label.toLowerCase()}</em><ChevronDown /></summary>
    {times.scope && <p>{times.scope}</p>}
    {times.rows.map(row => <div key={row.label} className="pb-duration">
      <b>{row.label}</b><small>{row.sample ?? row.reports + " player reports"}</small>
      <strong>{row.duration}</strong><div><i style={{width:100 * row.hours / longest + "%"}} /></div>
    </div>)}
    <a href={times.sourceUrl} target="_blank" rel="noopener noreferrer">Player estimates from HowLongToBeat</a>
  </details>;
}

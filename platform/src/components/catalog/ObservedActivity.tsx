import Link from "next/link";
import { released } from "@/lib/publicFacts/metrics";

export function ObservedActivity({ slug }: { slug: string }) {
  if (!process.env.PLAYBOUND_APPROVED_METRICS) return null;
  const result = released(slug, new Date());
  if (!result) return null;
  const { start, end, installs, sessions, footprint } = result;
  const completed = installs?.completedSeconds;
  return <details className="rounded-xl border border-border p-4 text-sm leading-relaxed">
    <summary className="cursor-pointer font-semibold">Observed PlayBound activity</summary>
    <p>30 days from {start} until {end} (exclusive, UTC). Only consenting PlayBound installations are included.</p>
    {installs && <p>First install attempts per installation · {installs.success} completed, {installs.failure} failed, {installs.cancelled} cancelled and {installs.unknown} unknown. Completion does not establish that the game launched.</p>}
    {completed && <p>Time from start to completion across {completed.n} successful attempts · Median {completed.median} seconds, 90th percentile {completed.p90} seconds.</p>}
    {footprint && <p>Installed game files for {footprint.edition} · {footprint.platform} build {footprint.build} · {footprint.n} installations. Median {footprint.medianMiB} MiB, 90th percentile {footprint.p90MiB} MiB. Excludes the download archive and player saves.</p>}
    {sessions && <p>First completed session per installation across {sessions.n} installations · Median {sessions.median} seconds, 90th percentile {sessions.p90} seconds.</p>}
    <Link className="underline" href="/standards#catalog-evidence">Sample limits and methodology</Link>
  </details>;
}

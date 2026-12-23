import Link from "next/link";
import { released } from "@/lib/publicFacts/metrics";

export function ObservedActivity({ slug }: { slug: string }) {
  if (!process.env.PLAYBOUND_APPROVED_METRICS) return null;
  const result = released(slug, new Date());
  if (!result) return null;
  const { start, end, installs, sessions, footprint } = result;
  const completed = installs?.completedSeconds;
  return <details className="rounded-xl border border-border p-4 text-sm leading-relaxed">
    <summary className="cursor-pointer font-semibold">How did it go for other players?</summary>
    <p>We counted players who opted in over the 30 days starting {start}, up to but excluding {end} (UTC).</p>
    {installs && <p>On the first try, {installs.success} installs finished, {installs.failure} failed and {installs.cancelled} were cancelled. We don’t know how {installs.unknown} ended. These numbers only cover installation.</p>}
    {completed && <p>Of {completed.n} completed installs, half took {completed.median} seconds or less. Nine in ten finished within {completed.p90} seconds.</p>}
    {footprint && <p>Installed game files for {footprint.edition} · {footprint.platform} build {footprint.build} · {footprint.n} installations. Half used up to {footprint.medianMiB} MiB. Nine in ten used up to {footprint.p90MiB} MiB. We left out downloads and saves.</p>}
    {sessions && <p>Of {sessions.n} first play sessions, half lasted up to {sessions.median} seconds. Nine in ten lasted up to {sessions.p90} seconds.</p>}
    <Link className="underline" href="/standards#catalog-evidence">How we count these results</Link>
  </details>;
}

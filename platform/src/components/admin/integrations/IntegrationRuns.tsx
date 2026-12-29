"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { RunRecord } from "@/lib/integrations/runs.server";

const STATE_TONE: Record<string, string> = {
  queued: "text-amber-600 dark:text-amber-400",
  running: "text-violet-600 dark:text-violet-400",
  done: "text-emerald-600 dark:text-emerald-400",
  failed: "text-red-600 dark:text-red-400",
  cancelled: "text-muted-foreground",
};

const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

async function post(body: unknown) {
  const res = await fetch("/api/admin/integrations/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** Paste store, GitHub or website links; each becomes a draft plus a Game integrator run. */
export function AddGamesForm() {
  const router = useRouter();
  const [reviews, setReviews] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const urls = text.split(/\s+/).map((u) => u.trim()).filter(Boolean);
    if (!urls.length) return;
    setBusy(true);
    setError(null);
    setNote(null);
    setReviews([]);
    try {
      const { results } = (await post({ action: "add", urls })) as { results: { url: string; error?: string; reviewSlug?: string }[] };
      const failed = results.filter((r) => r.error);
      const review = results.flatMap(r => r.reviewSlug ? [r.reviewSlug] : []);
      setReviews([...new Set(review)]);
      setNote(`${results.length - failed.length - review.length} queued${failed.length ? `, ${failed.length} refused` : ""}`);
      if (failed.length) setError(failed.map((f) => `${f.url}: ${f.error}`).join("\n"));
      setText(failed.map((f) => f.url).join("\n"));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not queue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <label className="block text-sm font-semibold" htmlFor="add-game-urls">
        Game links, one per line (Steam, GitHub, itch.io, Epic or the game&apos;s website), up to 20
      </label>
      <textarea
        id="add-game-urls"
        className="input min-h-32 w-full font-mono text-sm"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"https://store.steampowered.com/app/…\nhttps://github.com/owner/game"}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={busy || !text.trim()} onClick={submit}>
          {busy ? "Queuing…" : "Add and integrate"}
        </button>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </div>
      {reviews.map(slug => <Link key={slug} className="block text-sm text-primary underline" prefetch={false}
        href={`/admin/games/${slug}/status#media`}>Existing listing · Review {slug} on Status</Link>)}
      {error && <pre className="whitespace-pre-wrap text-sm text-red-600 dark:text-red-400">{error}</pre>}
    </div>
  );
}

/** Start (or re-run) the Game integrator for one game. */
export function RunIntegrationButton({ slug, disabled, reason }: { slug: string; disabled?: boolean; reason?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        className="btn-primary whitespace-nowrap"
        disabled={busy || disabled}
        title={reason}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await post({ action: "run", slug });
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not queue");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Queuing…" : "Run integration"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}

export function IntegrationRunList({ runs, showGame = true }: { runs: RunRecord[]; showGame?: boolean }) {
  const router = useRouter();
  if (!runs.length) return <p className="text-sm text-muted-foreground">No runs yet.</p>;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {runs.map((run) => (
        <li key={run.id} className="space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              {showGame && (
                <p className="truncate font-semibold">
                  {run.slug ? (
                    <Link href={`/admin/games/${run.slug}/status`} prefetch={false} className="hover:underline">
                      {run.slug}
                    </Link>
                  ) : (
                    run.sourceUrl ?? "New game"
                  )}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                <span className={`font-semibold capitalize ${STATE_TONE[run.state] ?? ""}`}>{run.state}</span>
                {" · "}
                {new Date(run.createdAt).toLocaleString()} · spent {dollars(run.costMicros)} of {dollars(run.budgetMicros)}
                {run.attempts > 1 ? ` · attempt ${run.attempts}` : ""}
              </p>
            </div>
            {(run.state === "queued" || run.state === "running") && (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={async () => {
                  await post({ action: "cancel", id: run.id }).catch(() => null);
                  router.refresh();
                }}
              >
                Cancel
              </button>
            )}
          </div>
          {run.error && <p className="text-sm text-red-600 dark:text-red-400">{run.error}</p>}
          {run.summary && <p className="whitespace-pre-wrap text-sm">{run.summary}</p>}
          {run.candidates.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">Suggested editions and mods</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {run.candidates.map((c) => (
                  <li key={`${c.kind}-${c.url}`}>
                    <span className="text-xs uppercase text-muted-foreground">{c.kind}</span>{" "}
                    <a href={c.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                      {c.title}
                    </a>
                    {c.why ? ` · ${c.why}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {run.logs.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">Log ({run.logs.length})</summary>
              <ul className="mt-1 space-y-0.5">
                {run.logs.map((l, i) => (
                  <li key={i}>
                    {new Date(l.at).toLocaleTimeString()} · {l.stage} · {l.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

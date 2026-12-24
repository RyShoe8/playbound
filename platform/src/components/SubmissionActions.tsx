"use client";

import Link from "next/link";
import { BaseGamePicker } from "@/components/submissions/BaseGamePicker";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { decisionMessage, type Outcome } from "@/lib/submissionDecision";

type Item = {
  id: string;
  kind: "game" | "mod" | "edition";
  baseGameSlug?: string;
  contactEmail: string;
  signedIn: boolean;
  status: "pending" | "approved" | "rejected";
  adminNotes?: string | null;
  decision?: Outcome;
  editor: string | null;
  emailStatus?: string;
  canRetry: boolean;
  awaitingClaim: boolean;
  slug: string;
};

const labels = {
  game: "Approve game",
  edition: "Approve as edition",
  playtest: "Approve as Playtest",
  mod: "Approve mod",
  reject: "Reject",
};
const button = "rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50";
const field = "mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

export function SubmissionActions({ item, games, writable }: {
  item: Item;
  games: { slug: string; title: string }[];
  writable: boolean;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<Outcome | null>(null);
  const [notes, setNotes] = useState("");
  const [slug, setSlug] = useState(item.slug);
  const [base, setBase] = useState(item.baseGameSlug || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ decision?: Outcome; editor: string | null; emailStatus: string }>();
  const needsBase = choice === "edition" || choice === "mod";
  const parent = games.find(g => g.slug === base);
  const selected = result?.decision ?? item.decision;
  const emailStatus = result?.emailStatus ?? item.emailStatus;

  async function decide(decision: Outcome | "retry-email") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/game-submissions/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(decision === "retry-email" ? { decision } : {
          decision, adminNotes: notes, slug: decision === "reject" ? undefined : slug,
          baseGameSlug: needsBase ? base : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save this decision.");
        return;
      }
      setResult({ ...data, decision: decision === "retry-email" ? selected : decision });
      router.refresh();
    } catch {
      setError("Couldn’t confirm the result. Refresh before trying again.");
    } finally {
      setBusy(false);
    }
  }

  if (item.status !== "pending" || result) {
    // Existing approvals used the old prefilled editor and may have no saved draft.
    const legacy = item.kind === "game" ? "/admin/games/new"
      : `/admin/games/${encodeURIComponent(item.baseGameSlug || "")}/${item.kind}s/new`;
    const editor = result?.editor || item.editor;
    return (
      <div className="mt-3 space-y-2 border-t border-border pt-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          {editor ? <Link className="font-semibold text-primary hover:underline" href={editor}>Open {selected === "playtest" ? "Playtest" : selected} editor →</Link>
            : item.status === "approved" && !selected && writable && <Link href={`${legacy}?fromSubmission=${item.id}`} className="text-primary">Open original prefilled editor →</Link>}
          {item.awaitingClaim && <span>Awaiting verified account</span>}
          {emailStatus === "sent" && <span className="text-muted-foreground">Decision email sent</span>}
          {emailStatus === "sending" && <span>Sending decision email…</span>}
          {emailStatus === "failed" && <span role="alert" className="text-destructive">Decision saved. Email failed.</span>}
          {writable && (emailStatus === "failed" || (emailStatus === "sending" && item.canRetry)) &&
            <button type="button" className={button} disabled={busy} onClick={() => decide("retry-email")}>Retry email</button>}
        </div>
        {item.adminNotes && <p className="text-muted-foreground">Private notes · {item.adminNotes}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    );
  }
  if (!writable) return null;
  const choices: Outcome[] = item.kind === "mod" ? ["mod", "reject"] : ["game", "edition", "playtest", "reject"];
  return (
    <fieldset disabled={busy} className="mt-4 min-w-0 space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap gap-2">
        {choices.map(key => (
          <button type="button" key={key} aria-pressed={choice === key}
            className={`${button} ${choice === key ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary"} ${key === "reject" ? "text-red-500" : ""}`}
            onClick={() => { setChoice(key); setError(""); }}>
            {labels[key]}
          </button>
        ))}
      </div>
      {choice && <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-4 text-sm">
        {needsBase && <BaseGamePicker games={games} value={base} onChange={setBase} />}
        {choice !== "reject" && <label className="block">Page slug
          <input className={field} value={slug} maxLength={80} onChange={e => setSlug(e.target.value)} />
        </label>}
        <label className="block">Private admin notes
          <textarea className={field} rows={2} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional. Only visible to the review team." />
        </label>
        <div className="space-y-1 border-l-2 border-primary/70 pl-3">
          <p className="break-words font-semibold">Decision email to {item.contactEmail}</p>
          <p className="leading-relaxed text-muted-foreground">{decisionMessage(choice, parent?.title || "the selected game")}</p>
        </div>
        {choice !== "reject" && <p className="text-xs text-muted-foreground">
          {item.signedIn ? "The submitting account gets edit access." : "A verified account matching the contact email can claim this page."} Nothing is published.
        </p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || (choice !== "reject" && (!slug.trim() || (needsBase && !parent)))}
            className={`${button} border-transparent ${choice === "reject" ? "bg-red-700 text-white" : "bg-primary text-primary-foreground"}`}
            onClick={() => decide(choice)}>
            {busy ? "Saving…" : choice === "reject" ? "Reject and notify" : "Create draft and notify"}
          </button>
          <button type="button" className={`${button} border-border`} onClick={() => setChoice(null)}>Cancel</button>
        </div>
      </div>}
    </fieldset>
  );
}

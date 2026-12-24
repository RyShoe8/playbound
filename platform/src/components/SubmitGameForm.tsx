"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Send } from "@/components/icons";
import { BaseGamePicker } from "@/components/submissions/BaseGamePicker";
import { featureLabels, submissionFeatures, submissionUrlLabels } from "@/lib/submissionFields";

const subscribe = () => () => {};

export function SubmitGameForm({ kind = "game", games = [], initialBaseGameSlug = "", genreOptions }: {
  genreOptions: string[];
  kind?: "game" | "mod" | "edition";
  games?: { slug: string; title: string }[];
  /** Preselected base game, e.g. from a game page's "Submit your mod" link. */
  initialBaseGameSlug?: string;
}) {
  const [baseGameSlug, setBaseGameSlug] = useState(initialBaseGameSlug);
  const interactive = useSyncExternalStore(subscribe, () => true, () => false);
  const { data: session } = useSession();
  const [title, setTitle] = useState("");
  const [gameUrl, setGameUrl] = useState("");
  const [genres, setGenres] = useState(["", ""]);
  const [features, setFeatures] = useState<string[]>([]);
  const [website, setWebsite] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [description, setDescription] = useState("");
  const [license, setLicense] = useState("");
  const [contactEmail, setContactEmail] = useState(session?.user?.email ?? "");
  const [submitterName, setSubmitterName] = useState(session?.user?.username ?? "");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    setMessage("");
    try {
      const res = await fetch("/api/game-submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          baseGameSlug: baseGameSlug || undefined,
          title,
          gameUrl,
          website,
          genres: genres.filter(Boolean),
          features,
          githubRepo,
          description,
          license,
          contactEmail,
          submitterName,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setState("done");
      } else {
        setState("error");
        setMessage(data?.error ?? "Something went wrong.");
      }
    } catch {
      setState("error");
      setMessage("Couldn't reach the server.");
    }
  }

  if (state === "done") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center">
        <Send className="mx-auto size-8 text-primary" />
        <h2 className="mt-3 text-xl font-extrabold">Thanks — we got it</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Your submission is in the review queue. We’ll email our decision to the address you provided.
          If approved, you’ll be able to edit your page in the Developer Portal.
        </p>
        <Link href="/discover" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
          Browse games →
        </Link>
      </div>
    );
  }

  const input =
    "mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40";
  const area =
    "mt-1 min-h-28 w-full rounded-lg border border-input bg-secondary/50 px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40";

  return (
    <form inert={!interactive} onSubmit={submit} className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
      {kind !== "game" && <BaseGamePicker games={games} value={baseGameSlug} onChange={setBaseGameSlug} />}
      <div>
        <label htmlFor="submission-title" className="text-xs font-semibold text-muted-foreground capitalize">{kind} title</label>
        <input id="submission-title" className={input} minLength={2} maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div>
        <label htmlFor="submission-url" className="text-xs font-semibold text-muted-foreground">{submissionUrlLabels[kind]}</label>
        <input id="submission-url" type="url" required maxLength={500} className={input}
          placeholder="https://" aria-describedby="submission-url-hint" value={gameUrl} onChange={e => setGameUrl(e.target.value)} />
        <p className="mt-1 text-xs text-muted-foreground" id="submission-url-hint">
          Link to the page where players can {kind === "mod" ? "get this mod" : `play or download this ${kind}`}.
        </p>
      </div>
      <div>
        <label htmlFor="submission-site" className="text-xs font-semibold text-muted-foreground">Official website (optional)</label>
        <input id="submission-site" className={input} type="url" maxLength={500} placeholder="https://"
          value={website} onChange={e => setWebsite(e.target.value)} />
      </div>
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold">Genres <span className="font-normal text-muted-foreground">· Choose up to two</span></legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {genres.map((genre, index) => (
            <select key={index} className={input} value={genre} aria-label={index ? "Second genre" : "First genre"}
              onChange={e => setGenres(genres.map((value, i) => i === index ? e.target.value : value))}>
              <option value="">{index ? "Second genre (optional)" : "Select a genre"}</option>
              {genreOptions.filter(option => option !== genres[1 - index]).map(option => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0 border-y border-border py-4">
        <legend className="pr-2 text-sm font-semibold">Features</legend>
        <p className="mb-2 text-xs text-muted-foreground">Check all the features this {kind} currently supports.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {submissionFeatures.map(feature => (
            <label key={feature} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-secondary/30 px-3 text-sm has-checked:border-primary/60 has-checked:bg-primary/10">
              <input type="checkbox" className="size-4 accent-primary" checked={features.includes(feature)}
                onChange={e => setFeatures(e.target.checked ? [...features, feature] : features.filter(f => f !== feature))} />
              {featureLabels[feature]}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="submission-description" className="text-xs font-semibold text-muted-foreground">{kind === "mod" ? "What does it change, and which game versions does it support?" : kind === "edition" ? "What makes this edition different, and how do players install it?" : "Why it belongs on PlayBound"}</label>
        <textarea id="submission-description" className={area} required minLength={20} maxLength={4000}
          value={description} onChange={e => setDescription(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="submission-github" className="text-xs font-semibold text-muted-foreground">GitHub repo (optional)</label>
          <input id="submission-github" className={input} maxLength={200} placeholder="owner/repo"
            value={githubRepo} onChange={e => setGithubRepo(e.target.value)} />
        </div>
        <div>
          <label htmlFor="submission-license" className="text-xs font-semibold text-muted-foreground">License (optional)</label>
          <input id="submission-license" className={input} maxLength={120} placeholder="e.g. GPL-3.0, MIT, CC0"
            value={license} onChange={e => setLicense(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="submission-name" className="text-xs font-semibold text-muted-foreground">Your name</label>
          <input id="submission-name" className={input} maxLength={80} value={submitterName} onChange={(e) => setSubmitterName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="submission-email" className="text-xs font-semibold text-muted-foreground">Contact email</label>
          <input
            className={input}
            id="submission-email"
            type="email"
            required
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
        </div>
      </div>
      {state === "error" && <p role="alert" className="text-xs text-destructive">{message}</p>}
      <button
        type="submit"
        disabled={!interactive || state === "busy"}
        className="h-10 w-full rounded-full bg-primary text-sm font-bold text-primary-foreground transition-all hover:brightness-110 disabled:opacity-60"
      >
        {state === "busy" ? "Submitting…" : "Submit for review"}
      </button>
    </form>
  );
}

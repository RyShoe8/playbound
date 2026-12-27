"use client";
import { PremiumSelect } from "@/components/ui/PremiumSelect";

import { useId, useMemo } from "react";
import { Check, CircleAlert, Plus, X } from "@/components/icons";
import type { GameFaq, InstallStep, QualityBar } from "@/lib/data/types";
import type { ReadinessField } from "@/lib/enrich";
import { QUALITY_BAR } from "@/lib/site";

const field =
  "mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40";
const area =
  "mt-1 w-full resize-y rounded-lg border border-input bg-secondary/50 px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40";
const label = "text-xs font-semibold text-muted-foreground";

function wordCount(text?: string | null): number {
  return (text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Live readiness checklist.
 *
 * Mirrors the server-side gate in lib/enrich.ts so the editor sees what is
 * missing before hitting Save, rather than discovering it in a 422.
 */
export function ReadinessPanel({
  fields,
  ready,
  kind,
}: {
  fields: ReadinessField[];
  ready: boolean;
  kind: "game" | "mod";
}) {
  const done = fields.filter((f) => f.done).length;

  return (
    <section
      className={`rounded-xl border p-4 ${
        ready ? "border-primary/40 bg-primary/5" : "border-border bg-card"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">
          {ready ? "Ready to publish" : "Not ready to publish"}
        </p>
        <span className="text-xs font-bold text-muted-foreground">
          {done} of {fields.length} complete
        </span>
      </div>

      {!ready && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Drafts save freely. Publishing needs the written fields below — a listing
          with no assessment undermines the claim that every {kind} on PlayBound
          was assessed by a person.
        </p>
      )}

      <ul className="mt-3 space-y-2">
        {fields.map((f) => (
          <li key={f.key} className="flex gap-2.5">
            {f.done ? (
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            ) : (
              <CircleAlert
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            )}
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold ${
                  f.done ? "text-muted-foreground line-through" : ""
                }`}
              >
                {f.label}
              </p>
              {!f.done && (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {f.why}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Source material fetched at import — read-only, never auto-pasted anywhere. */
export function SourceMaterialPanel({
  text,
  onDismiss,
}: {
  text: string;
  onDismiss: () => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">Source material (README)</p>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          aria-label="Dismiss source material"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        For reading, not pasting. Copying this into the long description would be
        duplicate content and would not rank.
      </p>
      <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-secondary/50 p-3 text-[11px] leading-relaxed whitespace-pre-wrap">
        {text}
      </pre>
    </section>
  );
}

/** What the importer established, and on what evidence. */
export function EvidencePanel({ evidence }: { evidence: string[] }) {
  if (!evidence.length) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-bold">What the import could establish</p>
      <ul className="mt-2 space-y-1.5">
        {evidence.map((line) => (
          <li key={line} className="text-[11px] leading-relaxed text-muted-foreground">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Editable list of short strings, used for bestFor / notFor / comparableTo. */
export function StringListEditor({
  title,
  hint,
  values,
  suggestions = [],
  onChange,
}: {
  title: string;
  hint: string;
  values: string[];
  suggestions?: string[];
  onChange: (next: string[]) => void;
}) {
  const unused = useMemo(
    () => suggestions.filter((s) => !values.includes(s)),
    [suggestions, values]
  );

  return (
    <div>
      <label className={label}>{title}</label>
      <p className="text-[11px] text-muted-foreground">{hint}</p>

      <div className="mt-2 space-y-2">
        {/*
          Keyed by index, not by value. These rows are identified by position —
          add appends, remove filters by index, edits happen in place, and
          nothing reorders. Including the value in the key changed it on every
          keystroke, so React tore down the input and rebuilt it, dropping focus
          after a single character.
        */}
        {values.map((value, i) => (
          <div key={i} className="flex gap-2">
            <input
              value={value}
              onChange={(e) => {
                const next = [...values];
                next[i] = e.target.value;
                onChange(next);
              }}
              className={`${field} mt-0`}
            />
            <button
              type="button"
              onClick={() => onChange(values.filter((_, x) => x !== i))}
              className="shrink-0 rounded-lg border border-border px-2.5 text-muted-foreground hover:text-foreground"
              aria-label={`Remove ${value}`}
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onChange([...values, ""])}
        className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold"
      >
        <Plus className="size-3" /> Add
      </button>

      {unused.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold text-muted-foreground">
            Suggested from catalog facts — click to add, then edit into your own words:
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {unused.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChange([...values, s])}
                className="rounded-full border border-dashed border-border px-2.5 py-1 text-left text-[11px] hover:border-primary/50"
              >
                + {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The four-criterion assessment. */
export function QualityBarEditor({
  value,
  verdictHighlight,
  onChange,
}: {
  value: QualityBar | null;
  verdictHighlight?: string;
  onChange: (next: QualityBar, highlight?: string) => void;
}) {
  const verdictId = useId();
  const bar: QualityBar = value ?? {
    genuinelyFree: false,
    finished: false,
    activelyMaintained: false,
    standsAlone: false,
    highQuality: false,
    verdict: "",
    lastVerified: new Date().toISOString().slice(0, 10),
  };

  const met = QUALITY_BAR.filter((c) => bar[c.key]).length;
  const verdict = [bar.verdict, verdictHighlight].filter(Boolean).join("\n\n");

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">The PlayBound Bar</p>
        <span className="text-xs font-bold text-muted-foreground">
          {met} of {QUALITY_BAR.length} met
        </span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        A game that fails any criterion should not be listed. If you are ticking
        boxes to get past the gate, the answer is to leave the game out.
      </p>

      <div className="mt-3 space-y-2.5">
        {QUALITY_BAR.map((criterion) => (
          <label key={criterion.key} className="flex gap-2.5">
            <input
              type="checkbox"
              checked={bar[criterion.key]}
              onChange={(e) => onChange({ ...bar, [criterion.key]: e.target.checked })}
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="min-w-0">
              <span className="block text-xs font-semibold">{criterion.title}</span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">
                {criterion.description}
              </span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4">
        <label className={label} htmlFor={verdictId}>
          Verdict ({bar.verdict.trim().length} chars in the opening paragraph, 40+ needed)
        </label>
        <p id={verdictId + "-hint"} className="text-[11px] text-muted-foreground">
          Start with a verdict that stands on its own. If PlayBound or a community edition
          changes how the game plays, leave a blank line and explain what players gain.
          Credit the people who made it possible.
        </p>
        <textarea
          id={verdictId}
          aria-describedby={verdictId + "-hint"}
          rows={5}
          value={verdict}
          onChange={(e) => {
            const [lead, extra] = splitVerdict(e.target.value);
            onChange({ ...bar, verdict: lead }, extra);
          }}
          className={area}
        />
      </div>

      <div className="mt-3">
        <label className={label}>Last verified</label>
        <input
          type="date"
          value={bar.lastVerified?.slice(0, 10) ?? ""}
          onChange={(e) => onChange({ ...bar, lastVerified: e.target.value })}
          className={field}
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          Shown publicly. Maintenance status has a shelf life — re-check at least
          every six months or <code>npm run verify:maintenance</code> will fail.
        </p>
      </div>
    </section>
  );
}

// Web, launcher and public feeds still use the opening quote and continuation
// separately. Keep unfinished newlines while typing and explicitly clear removed copy.
export function splitVerdict(text: string): [string, string] {
  const boundary = text.indexOf("\n\n");
  if (boundary <= 0 || boundary + 2 === text.length) return [text, ""];
  return [text.slice(0, boundary), text.slice(boundary + 2)];
}

/** Reusable editor for structured step lists (install, first play, multiplayer). */
export function StepListEditor({
  title,
  description,
  steps,
  onStepsChange,
  placeholder = "Step instruction…",
}: {
  title: string;
  description?: string;
  steps: InstallStep[];
  onStepsChange: (next: InstallStep[]) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <p className="text-sm font-bold">{title}</p>
      {description ? (
        <p className="mt-1 text-[11px] text-muted-foreground">{description}</p>
      ) : null}

      <div className="mt-3 space-y-2">
        {steps.map((step, i) => (
          <div key={i} className="rounded-lg border border-border p-2.5">
            <div className="flex gap-2">
              <PremiumSelect
                value={step.platform}
                onChange={(e) => {
                  const next = [...steps];
                  next[i] = {
                    ...step,
                    platform: e.target.value as InstallStep["platform"],
                  };
                  onStepsChange(next);
                }}
                className={`${field} mt-0 !w-32 shrink-0`}
              >
                <option value="all">All</option>
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
                <option value="android">Android</option>
                <option value="ios">iOS</option>
              </PremiumSelect>
              <button
                type="button"
                onClick={() => onStepsChange(steps.filter((_, x) => x !== i))}
                className="ml-auto shrink-0 rounded-lg border border-border px-2.5 text-muted-foreground hover:text-foreground"
                aria-label={`Remove step ${i + 1}`}
              >
                <X className="size-4" />
              </button>
            </div>
            <textarea
              rows={2}
              value={step.text}
              placeholder={placeholder}
              onChange={(e) => {
                const next = [...steps];
                next[i] = { ...step, text: e.target.value };
                onStepsChange(next);
              }}
              className={area}
            />
            <input
              value={step.command ?? ""}
              placeholder="Optional command"
              onChange={(e) => {
                const next = [...steps];
                next[i] = { ...step, command: e.target.value || undefined };
                onStepsChange(next);
              }}
              className={`${field} font-mono text-xs`}
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() =>
          onStepsChange([...steps, { platform: "all", text: "" }])
        }
        className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold"
      >
        <Plus className="size-3" /> Add step
      </button>
    </div>
  );
}

/** Install steps, First Play steps, Multiplayer steps, and FAQ — editable in admin. */
export function DerivedContentEditor({
  installSteps,
  firstPlaySteps = [],
  multiplayerGamingSteps = [],
  faq,
  onInstallStepsChange,
  onFirstPlayStepsChange,
  onMultiplayerGamingStepsChange,
  onFaqChange,
}: {
  installSteps: InstallStep[];
  firstPlaySteps?: InstallStep[];
  multiplayerGamingSteps?: InstallStep[];
  faq: GameFaq[];
  onInstallStepsChange: (next: InstallStep[]) => void;
  onFirstPlayStepsChange?: (next: InstallStep[]) => void;
  onMultiplayerGamingStepsChange?: (next: InstallStep[]) => void;
  onFaqChange: (next: GameFaq[]) => void;
}) {
  return (
    <section className="space-y-5 rounded-xl border border-border bg-card p-4">
      <StepListEditor
        title="Install steps"
        description="Generated from catalog facts when you save if left empty. Powers the install page and its HowTo structured data. Edit freely — your version always wins."
        steps={installSteps}
        onStepsChange={onInstallStepsChange}
      />

      {onFirstPlayStepsChange ? (
        <div className="border-t border-border pt-4">
          <StepListEditor
            title="First Play Steps (First-Time Guidance)"
            description="Optional steps shown to players on their first 1-2 launches (e.g. create profile, configure controls, register account)."
            steps={firstPlaySteps}
            onStepsChange={onFirstPlayStepsChange}
            placeholder="e.g. In the main menu, create a player profile..."
          />
        </div>
      ) : null}

      {onMultiplayerGamingStepsChange ? (
        <div className="border-t border-border pt-4">
          <StepListEditor
            title="Multiplayer Gaming Steps (Manual Join / Server Navigation)"
            description="Optional in-game navigation steps to reach party multiplayer servers or lobbies (use {address}, {host}, or {port} for dynamic substitution)."
            steps={multiplayerGamingSteps}
            onStepsChange={onMultiplayerGamingStepsChange}
            placeholder="e.g. Click Gather > Manual > Enter {address} and click Connect..."
          />
        </div>
      ) : null}

      <div className="border-t border-border pt-4">
        <p className="text-sm font-bold">FAQ</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Generated from catalog facts when you save if left empty. Drives FAQPage
          structured data and matches question-shaped searches.
        </p>

        <div className="mt-3 space-y-2">
          {faq.map((item, i) => (
            <div key={i} className="rounded-lg border border-border p-2.5">
              <div className="flex gap-2">
                <input
                  value={item.q}
                  placeholder="Question"
                  onChange={(e) => {
                    const next = [...faq];
                    next[i] = { ...item, q: e.target.value };
                    onFaqChange(next);
                  }}
                  className={`${field} mt-0 flex-1 font-semibold`}
                />
                <button
                  type="button"
                  onClick={() => onFaqChange(faq.filter((_, x) => x !== i))}
                  className="shrink-0 rounded-lg border border-border px-2.5 text-muted-foreground hover:text-foreground"
                  aria-label={`Remove question ${i + 1}`}
                >
                  <X className="size-4" />
                </button>
              </div>
              <textarea
                rows={2}
                value={item.a}
                placeholder="Answer"
                onChange={(e) => {
                  const next = [...faq];
                  next[i] = { ...item, a: e.target.value };
                  onFaqChange(next);
                }}
                className={area}
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onFaqChange([...faq, { q: "", a: "" }])}
          className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold"
        >
          <Plus className="size-3" /> Add question
        </button>
      </div>
    </section>
  );
}

/** Long-form prose field with a live word count against a target. */
export function ProseField({
  title,
  hint,
  value,
  minWords,
  rows = 10,
  onChange,
}: {
  title: string;
  hint: string;
  value: string;
  minWords?: number;
  rows?: number;
  onChange: (next: string) => void;
}) {
  const words = wordCount(value);
  const short = minWords !== undefined && words < minWords;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label className={label}>{title}</label>
        {minWords !== undefined && (
          <span
            className={`text-[11px] font-semibold ${
              short ? "text-muted-foreground" : "text-primary"
            }`}
          >
            {words} / {minWords} words
          </span>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
      <textarea
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={area}
      />
    </div>
  );
}

type SoundtrackValue = {
  composers: string[];
  composerLinks?: { composer: string; url: string }[];
  summary: string | null;
  includedWithGame: boolean | null;
  includedNote: string | null;
  links: { kind: "free" | "paid" | "stream" | "video"; label: string; url: string; price: string | null }[];
};

const EMPTY_SOUNDTRACK: SoundtrackValue = {
  composers: [], summary: null, includedWithGame: null, includedNote: null, links: [],
};

/**
 * Composer credits plus official places to get the music. Link only stores,
 * Bandcamp, the developer's own downloads and official streaming/YouTube
 * channels, never fan rips.
 */
export function SoundtrackEditor({
  value,
  onChange,
}: {
  value: SoundtrackValue | null | undefined;
  onChange: (next: SoundtrackValue | null) => void;
}) {
  const st = value ?? EMPTY_SOUNDTRACK;
  const update = (partial: Partial<SoundtrackValue>) => onChange({ ...st, ...partial });
  const included = st.includedWithGame === true ? "yes" : st.includedWithGame === false ? "no" : "";

  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div>
        <p className="text-sm font-bold">Soundtrack</p>
        <p className="text-[11px] text-muted-foreground">
          Shown on the game page. Link official sources only: stores, Bandcamp, the developer&apos;s
          own downloads, and the rights holder&apos;s Spotify or YouTube. Leave everything blank to hide it.
        </p>
      </div>
      <StringListEditor
        title="Composers"
        hint="One person or group per row."
        values={st.composers}
        onChange={(composers) => update({
          composers,
          // Retyping a name in place keeps its link; removing or reordering rows matches by name.
          composerLinks: (st.composerLinks ?? []).flatMap((l) => {
            if (composers.includes(l.composer)) return [l];
            const i = st.composers.indexOf(l.composer);
            return composers.length === st.composers.length && composers[i] ? [{ ...l, composer: composers[i] }] : [];
          }),
        })}
      />
      {st.composers.some((name) => name.trim()) && (
        <div>
          <p className={label}>Credit links</p>
          <p className="text-[11px] text-muted-foreground">
            Each person&apos;s own site or Bandcamp first, otherwise a profile page such as Wikipedia or MobyGames. Blank keeps the name as plain text.
          </p>
          <div className="mt-2 space-y-2">
            {[...new Set(st.composers.filter((name) => name.trim()))].map((name) => (
              <div key={name} className="grid items-center gap-2 sm:grid-cols-[12rem_1fr]">
                <span className="truncate text-sm">{name}</span>
                <input
                  value={st.composerLinks?.find((l) => l.composer === name)?.url ?? ""}
                  onChange={(e) => {
                    const others = (st.composerLinks ?? []).filter((l) => l.composer !== name);
                    update({ composerLinks: e.target.value ? [...others, { composer: name, url: e.target.value }] : others });
                  }}
                  placeholder="https://"
                  className={`${field} mt-0`}
                  aria-label={`Link for ${name}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <label className={label}>About the music</label>
        <textarea
          rows={3}
          value={st.summary ?? ""}
          onChange={(e) => update({ summary: e.target.value })}
          className={area}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div>
          <label className={label}>Comes with the game?</label>
          <select
            value={included}
            onChange={(e) =>
              update({ includedWithGame: e.target.value === "yes" ? true : e.target.value === "no" ? false : null })
            }
            className={field}
          >
            <option value="">Not stated</option>
            <option value="yes">Yes, included</option>
            <option value="no">No, sold separately</option>
          </select>
        </div>
        <div>
          <label className={label}>Included note</label>
          <input
            value={st.includedNote ?? ""}
            onChange={(e) => update({ includedNote: e.target.value })}
            placeholder="e.g. The GOG version includes the MP3 soundtrack as a goodie."
            className={field}
          />
        </div>
      </div>
      <div>
        <label className={label}>Links</label>
        <div className="mt-2 space-y-2">
          {st.links.map((link, i) => {
            const setLink = (partial: Partial<SoundtrackValue["links"][number]>) => {
              const links = [...st.links];
              links[i] = { ...link, ...partial };
              update({ links });
            };
            return (
              <div key={i} className="grid gap-2 sm:grid-cols-[8rem_9rem_1fr_7rem_auto]">
                <select
                  value={link.kind}
                  onChange={(e) => setLink({ kind: e.target.value as SoundtrackValue["links"][number]["kind"] })}
                  className={`${field} mt-0`}
                  aria-label="Link type"
                >
                  <option value="free">Free download</option>
                  <option value="paid">Buy the album</option>
                  <option value="stream">Streaming</option>
                  <option value="video">Music video</option>
                </select>
                <input
                  value={link.label}
                  onChange={(e) => setLink({ label: e.target.value })}
                  placeholder={link.kind === "video" ? "Song title" : "Bandcamp"}
                  className={`${field} mt-0`}
                  aria-label="Link label"
                />
                <input
                  value={link.url}
                  onChange={(e) => setLink({ url: e.target.value })}
                  placeholder="https://"
                  className={`${field} mt-0`}
                  aria-label="Link URL"
                />
                <input
                  value={link.price ?? ""}
                  onChange={(e) => setLink({ price: e.target.value })}
                  placeholder="$9.99"
                  className={`${field} mt-0`}
                  aria-label="Price"
                />
                <button
                  type="button"
                  onClick={() => update({ links: st.links.filter((_, x) => x !== i) })}
                  className="shrink-0 rounded-lg border border-border px-2.5 text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${link.label || "link"}`}
                >
                  <X className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => update({ links: [...st.links, { kind: "paid", label: "", url: "", price: null }] })}
          className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold"
        >
          <Plus className="size-3" /> Add link
        </button>
      </div>
    </div>
  );
}

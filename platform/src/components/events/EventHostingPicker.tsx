"use client";
import { useState } from "react";
import type { EventOption } from "@/lib/events/hosting";

export function EventHostingPicker({
  choices,
  game,
  edition,
  mode,
  change,
}: {
  choices: EventOption[];
  game: string;
  edition: string;
  mode: string;
  change: (game: string, edition: string, mode: string) => void;
}) {
  const [q, search] = useState("");
  const key = game ? game + ":" + (edition || "base") : "";
  const current = choices.find((c) => c.key === key);
  return (
    <fieldset className="grid gap-2 rounded-xl border border-border p-3 text-sm">
      <legend className="px-1 font-semibold">Game and hosting</legend>
      <input
        className="rounded-lg border border-border bg-background px-3 py-2"
        placeholder="Search games or editions"
        aria-label="Search games or editions"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <select
        aria-label="Game and edition"
        className="w-full rounded-lg border border-border bg-background p-2"
        value={key}
        onChange={(e) => {
          const c = choices.find((v) => v.key === e.target.value);
          change(
            c?.slug || "",
            c?.editionSlug || "",
            c?.hosted ? "hosted" : "event",
          );
        }}
      >
        <option value="">No game linked</option>
        {key && !current && <option value={key}>{key} · Unavailable</option>}
        {choices
          .filter(
            (c) =>
              c === current ||
              (c.title + " " + c.name).toLowerCase().includes(q.toLowerCase()),
          )
          .map((c) => (
            <option key={c.key} value={c.key}>
              {c.title}
              {c.editionSlug ? " / " + c.name : ""}
            </option>
          ))}
      </select>
      {game && (
        <>
          <select
            aria-label="Event hosting"
            className="w-full rounded-lg border border-border bg-background p-2"
            value={mode}
            onChange={(e) => change(game, edition, e.target.value)}
          >
            {mode === "" && (
              <option value="">Keep existing scheduling rules</option>
            )}
            <option value="event">Event only</option>
            <option disabled={!current?.hosted} value="hosted">
              PlayBound hosted
            </option>
          </select>
          <p className="text-muted-foreground">
            {current?.hosted
              ? current.region + " · up to " + current.max + " players"
              : current?.reason || "Unavailable"}{" "}
            ·{" "}
            {mode === "hosted"
              ? "Capacity is checked again at warmup."
              : "No new reservation requested."}
          </p>
        </>
      )}
    </fieldset>
  );
}

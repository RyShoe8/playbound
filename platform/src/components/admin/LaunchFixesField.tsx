"use client";

import { useState } from "react";
import { launchFixesSchema, type LaunchFixes } from "@/lib/launchFixes";

/**
 * JSON editor for a game's launch fixes (launcherInstall.fixes).
 *
 * Per-game launcher fixes live here rather than in launcher code: the
 * launcher reads them from the catalog. The shape and the path tokens are
 * documented in src/lib/launchFixes.ts. Invalid JSON, or JSON that does not
 * match the schema, is shown as an error and not applied.
 */
export function LaunchFixesField({
  value,
  onChange,
  labelClassName,
  areaClassName,
}: {
  value: LaunchFixes | null | undefined;
  onChange: (next: LaunchFixes | null) => void;
  labelClassName: string;
  areaClassName: string;
}) {
  const [text, setText] = useState(() => (value && Object.keys(value).length ? JSON.stringify(value, null, 2) : ""));
  const [error, setError] = useState<string | null>(null);
  const platforms = [["win32", "Windows"], ["darwin", "macOS"], ["linux", "Linux"]] as const;
  const steam = value?.requiresSteam;
  const requiresSteam = (os: typeof platforms[number][0]) =>
    typeof steam === "boolean" ? steam : steam?.[os] ?? steam?.default ?? false;

  function toggleSteam(os: typeof platforms[number][0], checked: boolean) {
    const next = { ...value };
    const enabled = platforms.filter(([key]) => key === os ? checked : requiresSteam(key));
    if (enabled.length) next.requiresSteam = Object.fromEntries(enabled.map(([key]) => [key, true]));
    else delete next.requiresSteam;
    commit(Object.keys(next).length ? JSON.stringify(next, null, 2) : "");
  }

  function commit(raw: string) {
    setText(raw);
    if (!raw.trim()) {
      setError(null);
      onChange({});
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      setError(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    const result = launchFixesSchema.safeParse(parsed);
    if (!result.success) {
      const first = result.error.issues[0];
      setError(`${first?.path.join(".") || "fixes"}: ${first?.message || "invalid"}`);
      return;
    }
    setError(null);
    onChange(result.data);
  }

  return (
    <div>
      <fieldset className="mb-4" disabled={!!error}>
        <legend className={labelClassName}>Require Steam for a separate download</legend>
        <p className="mt-1 text-xs text-muted-foreground">
          Steam installs and games with a required Steam component already check automatically.
          Only select platforms where the separate download also needs Steam.
        </p>
        <div className="mt-2 flex flex-wrap gap-4">
          {platforms.map(([key, name]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={requiresSteam(key)}
                onChange={event => toggleSteam(key, event.target.checked)} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={labelClassName}>Launch fixes (JSON, optional)</label>
      <p className="mt-1 text-xs text-muted-foreground">
        What the launcher does for this game: preferred exe, extra args or env, config writers, window size, mods folder.
        See src/lib/launchFixes.ts for the shape.
      </p>
      <textarea
        value={text}
        onChange={(e) => commit(e.target.value)}
        rows={text ? Math.min(18, text.split("\n").length + 1) : 3}
        spellCheck={false}
        className={`${areaClassName} font-mono text-xs`}
        placeholder='{ "exeHint": "Game.exe" }'
      />
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

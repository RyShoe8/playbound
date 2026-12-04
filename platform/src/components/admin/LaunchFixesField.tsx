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

  function commit(raw: string) {
    setText(raw);
    if (!raw.trim()) {
      setError(null);
      onChange(null);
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
    onChange(Object.keys(result.data).length ? result.data : null);
  }

  return (
    <div>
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

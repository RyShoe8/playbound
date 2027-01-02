import type { GameHostHealth } from "./client";

export const KLEI_TOKEN_NEEDED = "Add a private Klei cluster token to the test room and retry";

// Older agents saved preflight blocks as failed starts. Keep the gate closed
// without copying raw host diagnostics (which can contain paths) to the report.
export function startupBlock(test?: { ok?: boolean; error?: string | null }) {
  if (!test || test.ok !== false) return null;
  if (test.error === "Shared installation maintenance is queued or running; new starts are paused") {
    return "Retry after the shared installation update finishes";
  }
  if (test.error?.endsWith("A Klei cluster token is required at this server's private cluster_token.txt")) {
    return KLEI_TOKEN_NEEDED;
  }
  return null;
}

export function inspectRecipe(
  health: GameHostHealth | undefined,
  recipe: string,
  stale = false,
  scope: "recipe" | "base-only" = "recipe",
) {
  const state = health?.gameStatus?.[recipe],
    test = scope === "base-only" ? undefined : health?.lastSpawnTest?.[recipe];
  const version = health?.gameVersions?.[recipe] ?? null;
  const block = startupBlock(test);
  const reason =
    !health || stale
      ? "VPS check unavailable"
      : !state
        ? "Recipe missing on VPS"
        : !state.installed && state.storage !== "rogly"
          ? "Server files missing"
          : !state.ready
            ? "Server unavailable"
            : test?.ok === false
              ? block ?? "Startup test failed"
              : (test?.revision &&
                    state.revision &&
                    test.revision !== state.revision) ||
                  (test?.version && version && test.version !== version)
                ? "Version changed · retest"
                : "Ready";
  const verified = Boolean(
    test?.ok &&
      reason === "Ready" &&
      ((test.revision && state?.revision === test.revision) ||
        (test.version && version === test.version)),
  );
  return {
    recipe,
    version,
    reason,
    ready: reason === "Ready",
    installed: state?.installed ?? null,
    testedAt: test?.at ?? null,
    testPassed: block ? null : test?.ok ?? null,
    verified,
    testLabel: !health || stale ? "Current host check unavailable"
      : scope === "base-only" ? "No separate edition startup result on this host"
      : !test ? "No startup result on this host"
      : block ? "Startup blocked"
      : !test.ok ? "Startup failed"
      : verified ? "Startup verified"
      : "Passed · version unconfirmed",
  };
}
export function readyRecipes(health?: GameHostHealth) {
  return new Set(
    Object.keys(health?.gameStatus ?? {}).filter(
      (key) => inspectRecipe(health, key).ready,
    ),
  );
}

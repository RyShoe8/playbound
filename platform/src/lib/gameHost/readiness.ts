import type { GameHostHealth } from "./client";

// Older agents recorded some refused starts as binary failures. Keep them
// blocked until a fresh startup check succeeds. Never expose raw agent logs.
function blockedStart(recipe: string, error?: string | null) {
  if (error?.startsWith("Shared installation maintenance is queued or running"))
    return "Retry after the shared installation finishes updating";
  if (recipe === "dont-starve-together" && error?.includes("A Klei cluster token is required"))
    return "Add a Klei cluster token to the private test server, then retry";
  return null;
}

export function inspectRecipe(
  health: GameHostHealth | undefined,
  recipe: string,
  stale = false,
) {
  const state = health?.gameStatus?.[recipe],
    test = health?.lastSpawnTest?.[recipe];
  const version = health?.gameVersions?.[recipe] ?? null;
  const blocked = test?.ok === false ? blockedStart(recipe, test.error) : null;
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
              ? blocked ?? "Startup test failed"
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
    testPassed: blocked ? null : test?.ok ?? null,
    verified,
    testLabel: blocked ? "Startup check blocked" : !test
      ? "No startup test"
      : !test.ok
        ? "Startup failed"
        : verified
          ? "Startup verified"
          : reason === "Version changed · retest"
            ? "Previous build passed"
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

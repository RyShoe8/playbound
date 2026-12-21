import type { GameHostHealth } from "./client";

export function inspectRecipe(
  health: GameHostHealth | undefined,
  recipe: string,
  stale = false,
) {
  const state = health?.gameStatus?.[recipe],
    test = health?.lastSpawnTest?.[recipe];
  const version = health?.gameVersions?.[recipe] ?? null;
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
              ? "Startup test failed"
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
    testPassed: test?.ok ?? null,
    verified,
    testLabel: !test
      ? "No startup test"
      : !test.ok
        ? "Startup failed"
        : verified
          ? "Startup verified"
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

import ReleaseObservation from "@/lib/models/ReleaseObservation";
import type { Scope } from "./evidence";
import { factsEnabled } from "./index";

type Target = Pick<Scope, "game" | "entity" | "target">;
export function releaseId(scope: Target) {
  return [scope.game, scope.entity, scope.target].join(":");
}

export function releaseVersion(result: { status: string; detectedVersion?: string | null }) {
  const version = result.detectedVersion?.trim();
  return (result.status === "ok" || result.status === "updated") && version &&
    /^(?=.*[0-9])[a-z0-9][a-z0-9._+ -]{0,79}$/i.test(version) ? version : undefined;
}

// Keep observations private. A probe may see a release before a pinned installer adopts it.
export async function observeRelease(scope: Target, result: Parameters<typeof releaseVersion>[0]) {
  const version = releaseVersion(result);
  if (!version || !factsEnabled(scope.game, process.env.PLAYBOUND_RELEASE_TRACKING ?? "")) return;
  const _id = releaseId(scope);
  const observed = new Date();
  try {
    // The equality filter and conditional append share an atomic update. Retries with
    // the same version never advance the change date, even in concurrent sweeps.
    const changed = { $ne: ["$version", version] };
    await ReleaseObservation.updateOne({ _id }, [{ $set: {
      game: scope.game, entity: scope.entity, target: scope.target, version, observed: { $cond: [changed, observed, "$observed"] },
      changes: { $cond: [changed, { $slice: [{ $concatArrays: [
        { $ifNull: ["$changes", []] }, [{ version, observed }],
      ] }, -50] }, "$changes"] },
    } }], { upsert: true, updatePipeline: true, setDefaultsOnInsert: false });
  } catch {
    console.warn("[catalog-versions] Could not record version observation", _id);
  }
}

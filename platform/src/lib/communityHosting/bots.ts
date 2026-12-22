import review from "../../../game-host/communityBots.json";

const fill = new Map(Object.entries(review.fill));
const mode = new Map(Object.entries(review.mode));
const none = new Set(review.none);

export function serverBots(recipe: string) {
  const detail = fill.get(recipe);
  if (detail) return { kind: "fill", detail } as const;
  const limited = mode.get(recipe);
  if (limited) return { kind: "mode", detail: limited } as const;
  if (none.has(recipe)) return { kind: "none", detail: "No automatic player bots in this server recipe." } as const;
  return { kind: "review", detail: "Check native bot fill, supported modes and human player counts." } as const;
}

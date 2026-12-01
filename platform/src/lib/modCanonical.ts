export type ModIdentity = { slug: string; baseGameSlug: string; canonicalModSlug?: string | null };

/** Never collapse editions, different base games, missing targets or chains. */
export function canonicalModIn<T extends ModIdentity>(mod: T, bySlug: ReadonlyMap<string, T>): T {
  const target = mod.canonicalModSlug ? bySlug.get(mod.canonicalModSlug) : undefined;
  return target && !target.canonicalModSlug && target.baseGameSlug === mod.baseGameSlug ? target : mod;
}

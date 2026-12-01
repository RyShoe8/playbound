/** A review hold is independent of publication and preserves existing libraries. */
export type ModSourceReview = { sourceReviewStatus?: "unverified" | null; sourceReviewNote?: string | null };

export function modSourceUnavailable(mod: ModSourceReview): boolean {
  return mod.sourceReviewStatus === "unverified";
}

export function modSourceNotice(mod: ModSourceReview): string | null {
  return modSourceUnavailable(mod)
    ? mod.sourceReviewNote?.trim() || "We haven't verified a separate download for this listing. Installation is unavailable while we check its source."
    : null;
}

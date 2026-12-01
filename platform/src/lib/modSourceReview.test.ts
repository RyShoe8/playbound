import { describe, expect, it } from "vitest";
import { modSourceNotice, modSourceUnavailable } from "./modSourceReview";
import { modPayloadSchema, emptyModDraft } from "./modPayload";

describe("mod source review", () => {
  it("leaves existing records alone until a reviewed hold is explicitly set", () => {
    expect(modSourceUnavailable({})).toBe(false);
    expect(modSourceNotice({ sourceReviewNote: "An old note" })).toBeNull();
  });
  it("returns the curator's reason and a useful fallback", () => {
    expect(modSourceNotice({ sourceReviewStatus: "unverified", sourceReviewNote: " Engine feature. " })).toBe("Engine feature.");
    expect(modSourceNotice({ sourceReviewStatus: "unverified" })).toContain("Installation is unavailable");
  });
  it("preserves the hold through CMS edits and allows an explicit review to clear it", () => {
    const valid = { ...emptyModDraft("game"), slug: "example", title: "Example", tagline: "Example", description: "Example", sourceReviewStatus: "unverified", sourceReviewNote: "No package found" };
    expect(modPayloadSchema.parse(valid).sourceReviewStatus).toBe("unverified");
    expect(modPayloadSchema.parse({ ...valid, sourceReviewStatus: null }).sourceReviewStatus).toBeNull();
    expect(modPayloadSchema.safeParse({ ...valid, sourceReviewStatus: "ready" }).success).toBe(false);
  });
});

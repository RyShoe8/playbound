import { describe, expect, it } from "vitest";
import { saveExclusion } from "./saveApplicability";

describe("desktop save portability", () => {
  it("distinguishes sandboxed progress from an account or a single match", () => {
    expect(saveExclusion("volleyball-legends")).toContain("Roblox");
    expect(saveExclusion("baseball-9")).toContain("sandbox");
    expect(saveExclusion("monster-hunter-frontier")).toContain("community server");
    expect(saveExclusion("umamusume-pretty-derby")).toContain("Data Link");
    expect(saveExclusion("trackmania")).toContain("Ubisoft account");
    expect(saveExclusion("trackmania")).toContain("replay files separately");
    expect(saveExclusion("trackmania-nations-forever")).toBeNull();
    expect(saveExclusion("librecorsa")).toContain("identity key");
    expect(saveExclusion("xonotic")).toBeNull();
    expect(saveExclusion("cityrt")).toContain("browser");
    expect(saveExclusion("asphalt-legends")).toContain("account");
    expect(saveExclusion("teeworlds")).toContain("No persistent");
  });
  it.each(["minecraft", "veloren", "unfortunate-spacemen", "unknown"])(
    "keeps missing or unresolved payloads visible for %s",
    slug => expect(saveExclusion(slug)).toBeNull()
  );
});

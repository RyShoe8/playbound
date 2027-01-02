import { describe, expect, it } from "vitest";
import { saveExclusion, saveReviewNote } from "./saveApplicability";

describe("desktop save portability", () => {
  it("distinguishes sandboxed progress from an account or a single match", () => {
    expect(saveExclusion("volleyball-legends")).toContain("Roblox");
    expect(saveExclusion("bastante-bueno-lucha-libre")).toContain("one-on-one");
    expect(saveExclusion("party-jousting")).toContain("Round scores");
    expect(saveExclusion("populous-reincarnated")).toContain("PopRe account");
    expect(saveExclusion("populous-the-beginning")).toBeNull();
    expect(saveExclusion("baseball-9")).toContain("sandbox");
    expect(saveExclusion("monster-hunter-frontier")).toContain("community server");
    expect(saveExclusion("valor-mmo")).toContain("characters on its server");
    expect(saveExclusion("snapshot-vr")).toContain("SnapshotVR.com");
    expect(saveExclusion("blackwake")).toBeNull();
    expect(saveReviewNote("blackwake")).toContain("Steam");
    expect(saveExclusion("nazi-zombies-portable")).toContain("no high scores");
    expect(saveExclusion("sbox")).toContain("Steam Cloud");
    expect(saveExclusion("no-love-lost")).toBeNull();
    expect(saveExclusion("umamusume-pretty-derby")).toContain("Data Link");
    expect(saveExclusion("trackmania")).toContain("Ubisoft account");
    expect(saveExclusion("trackmania")).toContain("replay files separately");
    expect(saveExclusion("trackmania-nations-forever")).toBeNull();
    expect(saveExclusion("librecorsa")).toContain("identity key");
    expect(saveExclusion("xonotic")).toBeNull();
    expect(saveExclusion("cityrt")).toContain("browser");
    expect(saveExclusion("asphalt-legends")).toContain("account");
    expect(saveExclusion("teeworlds")).toContain("No persistent");
    expect(saveExclusion("pirates-online-classic")).toContain("account or server");
    for (const slug of ["last-resort", "road-rash-30th-anniversary-edition", "total-annihilation-commander-pack"]) {
      expect(saveExclusion(slug)).toBeNull();
    }
  });
  it.each([
    ["the-simpsons-arcade-game", "Mr. Plow Edition"],
    ["skylance", "high score in memory"],
    ["openage", "fresh test world"],
    ["dr-langeskov-the-tiger-and-the-terribly-cursed-emerald-a-whirlwind-heist", "one sitting"],
    ["grid-leader", "in memory"],
    ["ye-guild-clerk", "no save function"],
    ["bfme-arena", "ladder account"],
    ["ironwolf", "free non-VR"],
    ["carnage3d", "fresh scenario"],
    ["sven-co-op", "quicksave"],
    ["no-more-room-in-hell", "during a match"],
    ["microsoft-allegiance", "servers track"],
  ])("explains which data is outside file sync for %s", (slug, detail) => {
    expect(saveExclusion(slug)).toContain(detail);
    expect(saveExclusion(slug + "-mod")).toBeNull();
  });
  it.each(["minecraft", "veloren", "unfortunate-spacemen", "unknown"])(
    "keeps missing or unresolved payloads visible for %s",
    slug => expect(saveExclusion(slug)).toBeNull()
  );
});

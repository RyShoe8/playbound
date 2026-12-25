import { describe, it, expect } from "vitest";
import { comparisons } from "@/lib/data/comparisons";
import { alternativePages } from "@/lib/data/alternatives";
import { availableVerdict, questionsFor, openingChoices, interests } from "./choices";

describe("interactive guides", () => {
  it("keeps a withdrawn game out of the recommendation", () => {
    const page = alternativePages[0];
    const fallback = page.picks.find((p) => p.slug !== page.topPick)!;
    expect(availableVerdict(page, new Set([fallback.slug]))).toBe(fallback.pitch);
    expect(availableVerdict(page, new Set([page.topPick]))).toBe(page.verdict);
  });
  it("gives each comparison three distinct decisions in the same left/right order", () => {
    for (const cmp of comparisons.filter((c) => c.slug !== "mindustry-vs-factorio")) {
      const questions = questionsFor(cmp);
      expect(questions, cmp.slug).toHaveLength(3);
      expect([questions[0].a, questions[0].b], cmp.slug).toEqual(openingChoices[cmp.slug]);
      expect(new Set(questions.map((q) => q.aspect)).size, cmp.slug).toBe(3);
      for (const row of questions.slice(1)) {
        expect(cmp.rows).toContainEqual(row);
        expect(row.a).not.toBe(row.b);
      }
    }
  });
  it("gives each alternative a different reason to pick it", () => {
    for (const page of alternativePages.filter((p) => p.slug !== "diablo" && p.picks.length > 1)) {
      const choices = page.picks.map((pick) => interests[page.slug]?.[pick.slug]);
      expect(choices.every(Boolean), page.slug).toBe(true);
      expect(new Set(choices).size, page.slug).toBe(page.picks.length);
    }
  });
  it("uses editorial differences for future matchups without a custom opening", () => {
    const cmp = { ...comparisons[0], slug: "new-comparison" };
    const questions = questionsFor(cmp);
    expect(questions).toHaveLength(3);
    expect(questions.every((row) => row.a !== row.b && cmp.rows.includes(row))).toBe(true);
  });
});

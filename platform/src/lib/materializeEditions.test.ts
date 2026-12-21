import { describe, expect, it } from "vitest";
import { editions, type EditionSeed } from "@/lib/data/editions";
import EditionModel from "@/lib/models/Edition";
import { mergeStoredAndSeedEditions, toEdition } from "@/lib/editions";
import { planSeedMaterialization } from "@/lib/materializeEditions";

const seed = (gameSlug: string, slug: string, extra: Partial<EditionSeed> = {}): EditionSeed => ({
  gameSlug, slug, name: slug, shortDescription: "", description: "", installMethod: "manual", ...extra,
});
const keys = (plan: ReturnType<typeof planSeedMaterialization>) => plan.create.map((c) => c.key);

describe("planSeedMaterialization", () => {
  it("creates only what is missing", () => {
    const plan = planSeedMaterialization(
      [seed("a", "one"), seed("a", "two"), seed("gone", "x")],
      [{ gameSlug: "a", slug: "one" }],
      new Set(["a"])
    );
    expect(keys(plan)).toEqual(["a:two"]);
    expect(plan.skipped).toEqual(["a:one (already stored)", "gone:x (no such game)"]);
  });

  it("does not duplicate an edition stored under its old slug", () => {
    const plan = planSeedMaterialization(
      [seed("holocure", "multiplayer-mod")],
      [{ gameSlug: "holocure", slug: "playbound" }],
      new Set(["holocure"])
    );
    expect(plan.create).toEqual([]);
  });

  it("does not restore a deleted seed edition", () => {
    const plan = planSeedMaterialization(
      [seed("a", "one")],
      [{ gameSlug: "a", slug: "one", suppressesSeed: true }],
      new Set(["a"])
    );
    expect(plan.create).toEqual([]);
  });

  it("never gives a game a second default", () => {
    const seeds = [seed("a", "one", { isDefault: true })];
    const games = new Set(["a"]);
    expect(planSeedMaterialization(seeds, [{ gameSlug: "a", slug: "x", isDefault: true }], games).create[0].isDefault).toBe(false);
    expect(planSeedMaterialization(seeds, [{ gameSlug: "a", slug: "x", isDefault: true, suppressesSeed: true }], games).create[0].isDefault).toBe(true);
  });
});

describe("a stored copy of a seed edition", () => {
  // Null and undefined both mean "not set" to every reader of an Edition.
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value, (_k, v) => (v === null ? undefined : v)));

  it("serves the same content as the seed it was copied from", async () => {
    for (const s of editions) {
      const siblings = editions.filter((e) => e.gameSlug === s.gameSlug && e.slug !== s.slug).map((e) => e.slug);
      const [fromSeed] = mergeStoredAndSeedEditions(s.gameSlug, [], new Set(siblings));
      // Retired editions are filtered out whichever place they come from.
      if (!fromSeed) continue;
      const doc = new EditionModel({ ...s });
      await doc.validate();
      const strip = (edition: object) => {
        const copy = plain(edition);
        // Stored rows show the install recipe's version label; seeds do not.
        for (const key of ["id", "version", "createdAt", "updatedAt"]) delete copy[key];
        return copy;
      };
      expect(strip(toEdition(doc.toObject())), `${s.gameSlug}:${s.slug}`).toEqual(strip(fromSeed));
    }
  });
});

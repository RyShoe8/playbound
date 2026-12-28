import { describe, expect, it } from "vitest";
import { communityLinksPatch, filterFor, parseWave, validateWaveValues } from "../../scripts/insert-catalog-wave";

const draftWave = {
  id: "draft-game-review",
  operations: [{
    kind: "game",
    key: "example-game",
    requireStatus: "draft",
    expected: { tagline: "Old" },
    set: { tagline: "New" },
  }],
};

describe("catalog wave draft guard", () => {
  it("requires the game to remain Draft at both read and write", () => {
    const wave = parseWave(draftWave);
    expect(filterFor(wave.operations[0])).toEqual({ slug: "example-game", status: "draft" });
  });

  it("rejects invalid status constraints", () => {
    expect(() => parseWave({
      ...draftWave,
      operations: [{ ...draftWave.operations[0], requireStatus: "published" }],
    })).toThrow();
  });
});

describe("catalog wave status moves", () => {
  const move = (kind: string, from: string, to: string) => parseWave({
    id: "move-to-testing",
    operations: [{ kind, key: kind === "edition" ? "example-game/expanded" : "example-game", expected: { status: from }, set: { status: to } }],
  });

  it("moves only unpublished games to Testing", () => {
    for (const from of ["draft", "watchlist"]) {
      expect(filterFor(move("game", from, "testing").operations[0])).toEqual({ slug: "example-game", published: { $ne: true } });
    }
  });

  it("turns on only editions that stay hidden", () => {
    expect(filterFor(move("edition", "coming_soon", "active").operations[0]))
      .toEqual({ gameSlug: "example-game", slug: "expanded", visibility: "hidden" });
  });

  it("never publishes or takes anything out of the catalog", () => {
    for (const [kind, from, to] of [
      ["game", "draft", "published"], ["game", "testing", "published"], ["game", "testing", "ready"],
      ["game", "published", "testing"], ["edition", "active", "coming_soon"], ["mod", "draft", "testing"],
    ]) expect(() => move(kind, from, to)).toThrow("forbidden status");
  });

  it("rejects integrations and controls the site would ignore", async () => {
    const patch = (field: string, value: unknown) => validateWaveValues(parseWave({
      id: "wire-example-game", operations: [{ kind: "game", key: "example-game", expected: { [field]: null }, set: { [field]: value } }],
    }));
    await expect(patch("integrations", { party: { enabled: true } })).resolves.toBeUndefined();
    await expect(patch("integrations", { party: { enabeld: true } })).rejects.toThrow("example-game");
    await expect(patch("controls.schemes", [{ scheme: "keyboard", supported: true, bindings: [{ action: "Jump", input: "Space" }] }])).rejects.toThrow("source URL");
  });
});

describe("catalog wave community links", () => {
  const op = parseWave({ id: "add-discord-link", operations: [{
    kind: "game", key: "example-game",
    expected: { tagline: "Old", "communityLinks.officialDiscord.inviteUrl": null },
    set: { tagline: "New", "communityLinks.officialDiscord.inviteUrl": "https://discord.gg/example" },
  }] }).operations[0];

  it("creates the links object when an older game stores null", () => {
    expect(communityLinksPatch(op, { communityLinks: null })).toMatchObject({
      expected: { tagline: "Old", communityLinks: null },
      set: { tagline: "New", communityLinks: { officialDiscord: { inviteUrl: "https://discord.gg/example" } } },
    });
  });

  it("leaves other games' links alone", () => {
    expect(communityLinksPatch(op, { communityLinks: { officialDiscord: { inviteUrl: null } } })).toBe(op);
  });
});

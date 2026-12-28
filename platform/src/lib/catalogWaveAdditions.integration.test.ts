import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { readFileSync } from "node:fs";
import { parsePendingWave } from "../../scripts/insert-catalog-wave";
import { insertAdditions, parseAdditions, prepareAdditions } from "../../scripts/catalog-wave-additions";
import CatalogGame from "./models/CatalogGame";
import Edition from "./models/Edition";
import CatalogMod from "./models/CatalogMod";

const newGame = {
  kind: "game", key: "new-game", expected: null,
  insert: {
    status: "playtest", title: "New Game", tagline: "A new test game", description: "For local testing.",
    developerSlug: "test-team", releaseYear: 2000, sizeMB: 1, license: "Freeware",
    launchMethods: ["install"], website: "https://example.org/game",
    systemRequirements: { min: "Windows", recommended: "Unpublished" },
  },
};
const newEdition = {
  kind: "edition", key: "new-game/engine", expected: null,
  insert: {
    name: "Engine", shortDescription: "Standalone", description: "Independent release.",
    isStandalone: true, platforms: ["Windows"], links: {}, firstPlaySteps: [], version: "1",
    license: "Freeware", verificationNote: "Pending",
    installConfig: { playbound_installer: { kind: "direct-zip", url: "https://example.org/game.zip" } },
  },
};
const newMod = {
  kind: "mod", key: "new-mod", expected: null,
  insert: {
    status: "draft", title: "New Mod", tagline: "A new test mod", description: "For local testing.",
    baseGameSlug: "curated", developerSlug: "test-team", license: "Freeware", releaseYear: 2000, sizeMB: 1,
    website: "https://example.org/mod", downloadKind: "direct-zip", directUrl: "https://example.org/mod.zip",
    archiveSha256: "a".repeat(64), installRelativePath: ".",
  },
};
const example = { id: "example-insert", mode: "insert-only", operations: [newGame, newEdition, newMod] };
const pending = JSON.parse(readFileSync("scripts/catalog-wave.pending.json", "utf8"));
// Exercise the current batch before shipping, and keep testing after the Action clears it.
const singleEdition = pending.mode === "insert-only" && pending.operations[0]?.existingParentTitle;
const wave = parseAdditions(pending.mode === "insert-only" && !singleEdition ? pending : example);
// Games that a mod in the batch joins must already be in the catalog.
const present = [...new Set(["curated", ...wave.operations.flatMap(op => op.kind === "mod" ? [op.insert.baseGameSlug] : [])])];
let mongo: MongoMemoryReplSet;

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: "wave-isolated-test" });
  await Promise.all([CatalogGame.init(), Edition.init(), CatalogMod.init()]);
  await CatalogGame.collection.insertOne({ slug: "curated", title: "Curated", published: true, status: "published",
    launcherInstall: { fixes: { exeHint: "custom.exe" } }, custom: { unchanged: true } });
  for (const slug of present.slice(1)) await CatalogGame.collection.insertOne({ slug, title: slug, published: true, status: "published" });
  await Edition.collection.insertOne({ gameSlug: "curated", slug: "edition", name: "Keep", visibility: "public" });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

async function contents() {
  const games = await CatalogGame.collection.find().sort({ slug: 1 }).toArray();
  const editions = await Edition.collection.find().sort({ slug: 1 }).toArray();
  const mods = await CatalogMod.collection.find().sort({ slug: 1 }).toArray();
  return mongoose.mongo.BSON.serialize({ games, editions, mods });
}

describe("insert-only waves", () => {
  it("rejects a renamed copy of the base download before writing either record", async () => {
    const before = await contents();
    const copy = { ...newEdition, insert: { ...newEdition.insert,
      installConfig: { playbound_installer: { kind: "direct-zip", url: newGame.insert.website } } } };
    const batch = await prepareAdditions(parseAdditions({ ...example, operations: [newGame, copy] }));
    await expect(insertAdditions(batch)).rejects.toThrow(/same game or store listing/);
    expect(await contents()).toEqual(before);
  });

  it("rejects publication, arbitrary fields, duplicate keys, orphan editions, unsafe data and mixed patches", async () => {
    for (const extra of [{ status: "published" }, { published: true }, { _id: "other" }, { ownerUserId: "other" }]) {
      expect(() => parseAdditions({ ...example, operations: [
        { ...newGame, insert: { ...newGame.insert, ...extra } },
      ] })).toThrow();
    }
    for (const op of [newGame, { ...newEdition, key: "missing/engine" }, { ...newEdition, key: "new-game/official" },
      { ...newEdition, insert: { ...newEdition.insert, isStandalone: false } },
      { ...newEdition, insert: { ...newEdition.insert, visibility: "public" } },
      { ...newMod, insert: { ...newMod.insert, status: "published" } },
      { ...newMod, insert: { ...newMod.insert, archiveSha256: null } },
      { ...newEdition, insert: { ...newEdition.insert, installConfig: { playbound_installer: {
        kind: "github-installer", repo: "someone/else", assetPattern: "Setup" } } } },
      // A server's setup has to come from the server's own site.
      { ...newEdition, insert: { ...newEdition.insert, links: { website: "https://example.org/" }, installConfig: { playbound_installer: {
        kind: "direct-installer", url: "https://elsewhere.test/setup.exe", knownExePaths: ["Launcher.exe"] } } } },
      { kind: "game", key: "curated", expected: {}, set: { title: "Changed" } }]) {
      await expect(parsePendingWave({ ...example, operations: [newGame, op] })).rejects.toThrow();
    }
    await expect(parsePendingWave({ ...example, $set: {} })).rejects.toThrow(/Unsafe/);
  });

  it("preflights identities before writing anything", async () => {
    for (const identity of [{ slug: "curated" }, { title: "CURATED" }, { aliases: ["curated"] }]) {
      const before = await contents();
      const batch = await prepareAdditions(wave);
      Object.assign(batch.games.at(-1)!, identity);
      await expect(insertAdditions(batch)).rejects.toThrow(/identity conflict/);
      expect(await contents()).toEqual(before);
    }
  });

  it("adds a mod only to a game that exists and never over another mod", async () => {
    const only = (insert = {}) => prepareAdditions(parseAdditions({ ...example, operations: [
      { ...newMod, insert: { ...newMod.insert, ...insert } }] }));
    const before = await contents();
    await expect(insertAdditions(await only({ baseGameSlug: "missing-game" }))).rejects.toThrow(/Unknown base game/);
    expect(await contents()).toEqual(before);
    expect(await insertAdditions(await only())).toMatchObject({ insertedMods: ["new-mod"] });
    expect(await insertAdditions(await only())).toMatchObject({ insertedMods: [], existingMods: ["new-mod"] });
    await CatalogMod.collection.updateOne({ slug: "new-mod" }, { $set: { published: true, status: "published" } });
    await expect(insertAdditions(await only())).rejects.toThrow(/Mod identity conflict/);
    await CatalogMod.collection.deleteOne({ slug: "new-mod" });
  });

  it("rolls back all games on an edition insert failure", async () => {
    const before = await contents();
    // A batch without editions never reaches the edition write.
    const batch = wave.operations.some(op => op.kind === "edition") ? wave : parseAdditions(example);
    const fail = vi.spyOn(Edition, "insertMany").mockRejectedValueOnce(new Error("edition write failed"));
    try {
      await expect(insertAdditions(await prepareAdditions(batch))).rejects.toThrow("edition write failed");
    } finally { fail.mockRestore(); }
    expect(await contents()).toEqual(before);
  });

  it("adds only the named private records, binds parents and leaves a replay byte-identical", async () => {
    const before = await contents();
    const batch = await prepareAdditions(wave);
    const result = await insertAdditions(batch);
    expect(result.insertedGames).toHaveLength(batch.games.length);
    expect(result.insertedEditions).toHaveLength(batch.editions.length);
    expect(await CatalogGame.countDocuments()).toBe(present.length + batch.games.length);
    expect(await Edition.countDocuments()).toBe(1 + batch.editions.length);
    expect(result.insertedMods).toHaveLength(batch.mods.length);
    for (const op of wave.operations) {
      if (op.kind === "mod") {
        expect(await CatalogMod.findOne({ slug: op.key }).lean()).toMatchObject({
          published: false, status: "draft", baseGameSlug: op.insert.baseGameSlug, archiveSha256: op.insert.archiveSha256,
        });
      } else if (op.kind === "game") {
        expect(await CatalogGame.findOne({ slug: op.key }).lean()).toMatchObject({
          published: false, status: op.insert.status, title: op.insert.title, complete: false,
        });
      } else {
        const [gameSlug, slug] = op.key.split("/");
        const parent = await CatalogGame.findOne({ slug: gameSlug });
        const ed = await Edition.findOne({ gameSlug, slug });
        expect(String(ed.gameId)).toBe(String(parent._id));
        expect(ed.toObject()).toMatchObject({ verified: false, visibility: "hidden", isDefault: false,
          isStandalone: op.insert.isStandalone, installConfig: op.insert.installConfig });
      }
    }
    const originals = mongoose.mongo.BSON.serialize({
      games: await CatalogGame.collection.find({ slug: { $in: present } }).sort({ slug: 1 }).toArray(),
      editions: await Edition.collection.find({ gameSlug: "curated" }).toArray(),
      mods: [],
    });
    expect(originals).toEqual(before);
    const after = await contents();
    expect(await insertAdditions(await prepareAdditions(wave))).toMatchObject({ insertedGames: [], insertedEditions: [] });
    expect(await contents()).toEqual(after);
  });

  it("keeps a matching admin draft intact and links the new child to its real ID", async () => {
    const parent = { ...newGame, key: "other-game", insert: { ...newGame.insert,
      status: "draft", title: "Other Game", website: "https://example.org/other" } };
    const side = { ...newGame, key: "side-game", insert: { ...newGame.insert,
      title: "Side Game", website: "https://example.org/side" } };
    const child = { ...newEdition, key: "other-game/engine" };
    const partial = parseAdditions({ ...example, operations: [parent, side, child] });
    const { insertedId } = await CatalogGame.collection.insertOne({
      ...parent.insert, slug: parent.key, published: false, description: "Do not replace this edited description",
    });
    const snapshot = async () => mongoose.mongo.BSON.serialize((await CatalogGame.collection.findOne({ _id: insertedId }))!);
    const before = await snapshot();
    expect(await insertAdditions(await prepareAdditions(partial))).toMatchObject({
      existingGames: [parent.key], insertedGames: [side.key], insertedEditions: [child.key],
    });
    const stored = await Edition.findOne({ gameSlug: parent.key });
    expect(String(stored.gameId)).toBe(String(insertedId));
    expect(await snapshot()).toEqual(before);
    await Edition.collection.updateOne({ _id: stored._id }, { $set: { visibility: "public" } });
    const changed = await contents();
    await expect(insertAdditions(await prepareAdditions(partial))).rejects.toThrow("Edition identity conflict");
    expect(await contents()).toEqual(changed);
  });
  it("binds one new edition to an exact published parent without changing the game or siblings", async () => {
    const op = singleEdition ? pending.operations[0] : { ...newEdition, key: "live-parent/engine", existingParentTitle: "Live Parent" };
    const input = singleEdition ? pending : { ...example, operations: [op] };
    const [gameSlug, slug] = op.key.split("/");
    const batch = () => prepareAdditions(parseAdditions(input));
    expect(() => parseAdditions({ ...input, operations: [op, newGame] })).toThrow();
    expect(() => parseAdditions({ ...input, operations: [{ ...op, release: "install_verified",
      insert: { ...op.insert, name: "Changed after review" } }] })).toThrow();
    await expect(insertAdditions(await batch())).rejects.toThrow("published parent");
    const { insertedId } = await CatalogGame.collection.insertOne({
      slug: gameSlug, title: op.existingParentTitle, published: false, status: "draft", custom: { keep: true },
    });
    await expect(insertAdditions(await batch())).rejects.toThrow("published parent");
    await CatalogGame.collection.updateOne({ _id: insertedId }, { $set: { status: "published", published: true } });
    await Edition.collection.insertOne({ gameSlug, slug: "older", name: "Another edition", visibility: "public" });
    const snapshot = async () => mongoose.mongo.BSON.serialize({
      parent: await CatalogGame.collection.findOne({ _id: insertedId }),
      sibling: await Edition.collection.findOne({ gameSlug, slug: "older" }),
    });
    const before = await snapshot();
    expect(await insertAdditions(await batch())).toMatchObject({
      insertedGames: [], insertedMods: [], insertedEditions: [op.key], existingGames: [gameSlug],
    });
    const added = await Edition.findOne({ gameSlug, slug }).lean();
    expect(String(added?.gameId)).toBe(String(insertedId));
    expect(added).toMatchObject({ visibility: "hidden",
      status: "coming_soon", isDefault: false, verified: false,
      verificationLevel: "untested", platforms: op.insert.platforms,
      installConfig: op.insert.installConfig });
    expect(await snapshot()).toEqual(before);
    const after = await contents();
    expect(await insertAdditions(await batch())).toMatchObject({ insertedEditions: [], existingEditions: [op.key] });
    expect(await contents()).toEqual(after);
  });
});

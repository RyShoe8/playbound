const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { findArtwork } = require("./steamLibraryArt");

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pb-cache-")));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "620"));
  return root;
}

// Minimal JPEG frame markers for testing cache selection before browser decode.
function frame(w, h) {
  const bytes = Buffer.from("ffd8ffe00002ffc0000b080000000001011100ffd9", "hex");
  bytes.writeUInt16BE(h, 11);
  bytes.writeUInt16BE(w, 13);
  return bytes;
}

test("hash-named Steam portrait wins over the header, unrelated artwork and another app", async t => {
  const root = await fixture(t);
  await fs.writeFile(path.join(root, "620_header.jpg"), frame(460, 215));
  await fs.writeFile(path.join(root, "620", "a".repeat(40) + ".jpg"), frame(1920, 1080));
  await fs.writeFile(path.join(root, "620", "b".repeat(40) + ".jpg"), frame(600, 900));
  assert.deepEqual(await findArtwork([root], "620"), frame(600, 900));
  assert.equal(await findArtwork([root], "621"), null);
  assert.equal(await findArtwork([root], "../620"), null);
});

test("legacy header survives missing or corrupt covers, oversized files and symlinks", async t => {
  const root = await fixture(t);
  await fs.writeFile(path.join(root, "620_library_600x900.jpg"), "corrupt");
  await fs.writeFile(path.join(root, "620_header.jpg"), frame(460, 215));
  await fs.writeFile(path.join(root, "620", "header.jpg"), Buffer.alloc(2097153));
  if (process.platform !== "win32") {
    await fs.writeFile(path.join(root, "other.jpg"), frame(600, 900));
    await fs.symlink("../other.jpg", path.join(root, "620", "library_600x900.jpg"));
    await fs.symlink("620", path.join(root, "622"));
    assert.equal(await findArtwork([root], "622"), null);
  }
  assert.deepEqual(await findArtwork([root], "620"), frame(460, 215));
  await fs.writeFile(path.join(root, "620_library_600x900.jpg"), frame(300, 450));
  assert.deepEqual(await findArtwork([root], "620"), frame(300, 450));
});

/**
 * What a fixed-URL download gets called on disk.
 *
 * The name is not cosmetic — every install branch dispatches on its extension.
 * `fileName` in a recipe describes the Windows build, so when a per-platform
 * override swaps the URL the name has to follow, or Linux downloads 7KAA's
 * .tar.gz, saves it as 7kaa-install-2.15.7-win32.exe, and gets handed to the
 * installer branch that opens it at the desktop and waits forever.
 *
 * SourceForge makes it harder than a basename: it serves
 * .../7kaa-2.15.7-linux-x86-64.tar.gz/download, so the basename is "download"
 * and the filename is the segment before it.
 *
 * Run: node services/downloadName.test.js
 */

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { downloadFileName, isPortableArchive } = require("./downloadSelection");

test("portable platform overrides extract instead of opening a setup or copying an executable", () => {
  for (const name of ["client-mac.zip", "albion-linux.zip", "game.tar.bz2", "game.tar.gz", "game.7z"]) {
    assert.equal(isPortableArchive(name), true, name);
  }
  for (const name of ["setup.exe", "game.msi", "game.dmg", "game.AppImage", "client-linux"]) {
    assert.equal(isPortableArchive(name), false, name);
  }
});

/** The naming rule resolveDownload uses. */
function loadNamer() {
  return (entry, effectiveUrl) => downloadFileName(entry, effectiveUrl);
}

const nameFor = loadNamer();

const SEVEN_KAA = {
  slug: "seven-kingdoms-ancient-adversaries",
  fileName: "7kaa-install-2.15.7-win32.exe",
  url: "https://sourceforge.net/projects/skfans/files/7KAA%202.15.7/7kaa-install-2.15.7-win32.exe/download",
};
const SEVEN_KAA_LINUX =
  "https://sourceforge.net/projects/skfans/files/7KAA%202.15.7/7kaa-2.15.7-linux-x86-64.tar.gz/download";

test("a Mac tar.bz2 behind SourceForge download retains its archive format", () => {
  assert.equal(nameFor({ url: "https://example.com/win.zip", fileName: "win.zip" },
    "https://sourceforge.net/projects/gemrb/files/Releases/0.9.5/gemrb-macos-v0.9.5.tar.bz2/download"),
    "gemrb-macos-v0.9.5.tar.bz2");
});

test("Windows keeps the recipe's own fileName", () => {
  assert.equal(nameFor(SEVEN_KAA, SEVEN_KAA.url), "7kaa-install-2.15.7-win32.exe");
});

test("a Linux override is named from the URL, not from the Windows fileName", () => {
  /*
   * The regression. Before this, `name` stayed the .exe because it merely
   * contained a dot, and the tarball was installed as though it were a setup
   * program.
   */
  assert.equal(nameFor(SEVEN_KAA, SEVEN_KAA_LINUX), "7kaa-2.15.7-linux-x86-64.tar.gz");
});

test("the resulting name is what the install branches dispatch on", () => {
  const name = nameFor(SEVEN_KAA, SEVEN_KAA_LINUX);
  assert.match(name, /\.tar\.gz$/, "must extract, not openPath");
  assert.doesNotMatch(name, /\.exe$/i);
});

test("a percent-encoded path segment is decoded", () => {
  const entry = { slug: "x", fileName: "setup.exe", url: "https://ex/setup.exe" };
  assert.equal(
    nameFor(entry, "https://ex/files/My%20Game%201.0/my-game-linux.tar.xz/download"),
    "my-game-linux.tar.xz"
  );
});

test("a plain override URL still uses its basename", () => {
  const entry = { slug: "meteorite", fileName: "meteorite-win.zip", url: "https://cdn/meteorite-win.zip" };
  assert.equal(nameFor(entry, "https://cdn/meteorite-linux.zip"), "meteorite-linux.zip");
  assert.equal(nameFor(entry, "https://cdn/Meteorite-mac.zip"), "Meteorite-mac.zip");
});

test("scanning from the end picks the file, not an earlier archive-shaped folder", () => {
  const entry = { slug: "x", fileName: "a.exe", url: "https://ex/a.exe" };
  assert.equal(
    nameFor(entry, "https://ex/releases/game-1.0.zip/linux/game-1.0-linux.tar.gz/download"),
    "game-1.0-linux.tar.gz"
  );
});

test("an unusable override URL falls back rather than resolving to nothing", () => {
  const entry = { slug: "x", fileName: "x-setup.exe", url: "https://ex/x-setup.exe" };
  const got = nameFor(entry, "https://ex/download");
  assert.ok(got && got.includes("."), "a name is always produced");
});

test("a recipe with no fileName at all still gets named", () => {
  const entry = { slug: "x", url: "https://ex/thing.zip" };
  assert.equal(nameFor(entry, "https://ex/thing.zip"), "thing.zip");
});


test("numeric download endpoints use the platform archive name", () => {
  const entry = { url: "https://example.org/windows.zip", fileName: "windows.zip", fileNameMac: "client.dmg", fileNameLinux: "client.tar.gz" };
  assert.equal(downloadFileName(entry, "https://example.org/download/8", "darwin"), "client.dmg");
  assert.equal(downloadFileName(entry, "https://example.org/download/9", "linux"), "client.tar.gz");
  assert.equal(downloadFileName(entry, entry.url, "win32"), "windows.zip");
  assert.throws(() => downloadFileName({ ...entry, fileNameMac: "../client.dmg" }, "https://example.org/8", "darwin"), /Invalid platform/);
});

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const MAIN = require("./testing-mainSource").readMainSource();

function fn(name) {
  const start =
    MAIN.indexOf(`\nasync function ${name}(`) + 1 ||
    MAIN.indexOf(`\nfunction ${name}(`) + 1;
  assert.ok(start > 0, `${name} not found — main.js has been restructured`);
  let i = MAIN.indexOf("{", start);
  let d = 0;
  for (; i < MAIN.length; i += 1) {
    if (MAIN[i] === "{") d += 1;
    else if (MAIN[i] === "}") {
      d -= 1;
      if (d === 0) break;
    }
  }
  return MAIN.slice(start, i + 1);
}

test("installLocateThenZip checks loadState for existing base game install before prompting", () => {
  const body = fn("installLocateThenZip");
  assert.match(
    body,
    /loadState\(\)/,
    "installLocateThenZip must read existing state to find already-located base games"
  );
  assert.match(
    body,
    /DEFAULT_EDITION_SLUG/,
    "installLocateThenZip must check official/default base edition directory"
  );
  assert.match(
    body,
    /findKnownExecutable/,
    "installLocateThenZip must check findKnownExecutable on disk before prompting"
  );
  assert.match(
    body,
    /dialog\.showOpenDialog/,
    "installLocateThenZip must still prompt when no base game install is known"
  );
});

test("installLocateThenZip supports baseExeHint separate from target exeHint", () => {
  const body = fn("installLocateThenZip");
  assert.match(
    body,
    /entry\.baseExeHint/,
    "installLocateThenZip must respect entry.baseExeHint"
  );
  assert.match(
    body,
    /findExecutable\(gameDir,\s*targetExeHint\)/,
    "installLocateThenZip must look for the target edition exe, not just baseExeHint"
  );
});

test("owned-base overlay resolves ModDB and copies only required folders", () => {
  const body = fn("installLocateThenZip");
  assert.match(body, /hasRequiredBaseDirs\(cand\)/);
  assert.match(body, /moddb\.resolveModdbDownload\(configuredOverlayUrl\)/);
  assert.match(body, /entry\.baseCopySubdirs/);
  assert.match(body, /fsp\.cp\(source, target, \{ recursive: true \}\)/);
  assert.match(body, /verifyChecksumMd5\(downloadPath, entry\.checksumMd5 \|\| overlay\.md5\)/);
  assert.match(MAIN, /lower\.endsWith\("\.rar"\) && process\.platform === "win32"[\s\S]*?spawn\("tar\.exe"/);
});

test("installLocateThenZip merges nested GAME folder if overlay contains one", () => {
  const body = fn("installLocateThenZip");
  assert.match(
    body,
    /nestedGame/,
    "installLocateThenZip must merge nested GAME folder from overlay into gameDir"
  );
  assert.doesNotMatch(body, /nestedGame\s*&&\s*!findExecutable/);
  assert.match(body, /Data",\s*"interfac\.drs"/);
});

test("an explicit edition launch cannot fall back to another installed edition", () => {
  const body = fn("playGameInner");
  assert.match(body, /!editionSlug\s*&&\s*!exeOnDisk\(info\)\s*&&\s*playableExePath\(game\)/);
  assert.match(body, /!editionSlug\s*&&\s*!exeOnDisk\(info\)\s*&&\s*game\.editions/);
});

test("the official GOG SWGB edition uses its player.exe launch contract", () => {
  const body = fn("playGameInner");
  assert.match(body, /star-wars-galactic-battlegrounds-saga/);
  assert.match(body, /player\.exe/);
  assert.match(body, /xlogo1\.avi.*xintro\.avi.*battlegrounds_x1\.exe/s);
});

test("add-ons finish downloading before an existing install is replaced", () => {
  const body = fn("installLocateThenZip");
  const download = body.indexOf("processAddons(entry, addonsDir, selectedAddons)");
  const replace = body.indexOf("fsp.rm(gameDir, { recursive: true, force: true })");
  const merge = body.indexOf("mergeInto(addonsDir, gameDir)");
  assert.ok(download > 0 && download < replace && replace < merge);
  assert.match(MAIN, /installLocateThenZip\(slug, entry, editionExtra, selectedAddons\)/);
});

test("cancelling the folder picker opens a page only when the entry names one", () => {
  const body = fn("installLocateThenZip");
  assert.match(body, /\/eqgame\/i\.test\(baseExeHint\) \? "https:\/\/wiki\.project1999\.com\/" : null/);
  assert.match(body, /if \(wiki\) await safeOpenExternal/);
});

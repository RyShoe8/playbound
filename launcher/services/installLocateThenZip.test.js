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
  let i = MAIN.indexOf(") {", start) + 2;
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
  const download = fn("downloadOverlayStep");
  assert.match(download, /moddb\.resolveModdbDownload\(step\.url\)/);
  assert.match(body, /entry\.baseCopySubdirs/);
  assert.match(body, /fsp\.cp\(source, target, \{ recursive: true \}\)/);
  assert.match(download, /verifyChecksumMd5\(downloadPath, step\.checksumMd5 \|\| overlay\.md5\)/);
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

/** Run the real installLocateThenZip against folders on disk, with only downloads and prompts replaced. */
function runInstall(t, entry, { state = {}, knownExe = null, picked = null, extractArchive, processAddons } = {}) {
  const os = require("node:os");
  const fsp = require("node:fs/promises");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "locate-then-zip-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const under = (full, root) => !path.relative(root, full).startsWith("..");
  const installed = [];
  const downloaded = [];
  const marked = [];
  const findExecutable = (root, hint) => {
    const hit = fs.readdirSync(root, { recursive: true }).find((f) => path.basename(f).toLowerCase() === String(hint).toLowerCase());
    return hit ? path.join(root, hit) : null;
  };
  const scope = {
    path, fs, fsp, DEFAULT_EDITION_SLUG: "official", findExecutable,
    gamesRoot: () => path.join(dir, "games"),
    editionInstallDir: (slug, edition) => path.join(dir, "games", slug, edition),
    exeHintFor: (e) => e.exeHint,
    resolveInsideGameDir: (root, rel) => path.resolve(root, rel || ""),
    pathUnderRoot: under,
    loadState: () => (typeof state === "function" ? state(dir) : state),
    listEditionEntries: (record) => Object.entries(record.editions || {}).map(([editionSlug, e]) => ({ editionSlug, ...e })),
    catalogEntry: () => null,
    findKnownExecutable: () => (knownExe ? path.join(dir, knownExe) : null),
    dialog: { showOpenDialog: async () => (picked ? { filePaths: [path.join(dir, picked)] } : { canceled: true }) },
    win: undefined, safeOpenExternal: async () => {}, sendProgress: () => {},
    app: { getPath: () => path.join(dir, "temp") },
    downloadResilientArtifact: async ({ directUrl, dest }) => {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, directUrl);
      downloaded.push(directUrl);
    },
    verifyChecksumMd5: async () => {}, resolveDownload: async () => null,
    activeUpdate: false, renameWithRetry: require("./main/renameWithRetry").renameWithRetry,
    processAddons, extractArchive, sevenZipBinary: () => null,
    removeFileWithRetries: (f) => fsp.rm(f, { force: true }),
    markInstalled: (slug, info) => installed.push(info),
    markSteamCopy: (fixes, from, to) => marked.push([fixes, from, to]),
    reportInstall: () => {}, telemetry: { editionInstalled: () => {} }, editionInfoFor: () => ({}),
    require: (id) => id === "../autoUpdate" ? require("./autoUpdate") : require(id.replace("./services/", "./")),
    installLocatedNsis: () => assert.fail("only GMDX uses its own installer path"),
  };
  const source = `${fn("promoteStagingDir")}\n${fn("downloadOverlayStep")}\n${fn("installLocateThenZip")}\nreturn installLocateThenZip;`;
  const install = new Function(...Object.keys(scope), source)(...Object.values(scope));
  const write = (rel, text = "x") => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  for (const file of ["Far Cry/Bin32/FarCry.exe", "Far Cry/FCData/data.pak", "Far Cry/system.cfg"]) write(file);
  return {
    dir, write, installed, downloaded, marked,
    game: path.join(dir, "games", "far-cry", "a-mod"),
    run: () => install("far-cry", entry, { editionSlug: "a-mod" }),
  };
}

const FAR_CRY_MOD = {
  kind: "locate-then-zip", requiresBaseDir: true, editionId: "e1", versionLabel: "1.1",
  overlayUrl: "https://example.test/mod.zip", extraOverlays: [{ url: "https://example.test/patch.zip", dest: "Mods" }],
  exeHint: "FarCry.exe", baseExeHint: "FarCry.exe", baseRootDirs: ["Bin32", "FCData"],
  expectedPaths: ["Mods/AMod/ModDesc.txt"],
};
const extractMod = async (file, dest) => {
  const patch = /patch/.test(fs.readFileSync(file, "utf8"));
  const root = patch ? path.join(dest, "AMod") : path.join(dest, "Mods", "AMod");
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "ModDesc.txt"), patch ? "1.1" : "1.0");
};

test("a game whose program sits in a subfolder is copied whole, then patched in order", async (t) => {
  const job = runInstall(t, FAR_CRY_MOD, { knownExe: "Far Cry/Bin32/FarCry.exe", extractArchive: extractMod });
  const result = await job.run();
  assert.equal(result.status, "installed");
  assert.deepEqual(job.downloaded, ["https://example.test/mod.zip", "https://example.test/patch.zip"]);
  assert.ok(fs.existsSync(path.join(job.game, "FCData", "data.pak")));
  assert.ok(fs.existsSync(path.join(job.game, "system.cfg")));
  assert.equal(fs.readFileSync(path.join(job.game, "Mods", "AMod", "ModDesc.txt"), "utf8"), "1.1");
  assert.equal(job.installed[0].exe, path.join(job.game, "Bin32", "FarCry.exe"));
  assert.deepEqual(job.marked, [[undefined, path.join(job.dir, "Far Cry/Bin32/FarCry.exe"), path.join(job.game, "Bin32/FarCry.exe")]]);
  assert.ok(!fs.existsSync(path.join(job.dir, "Far Cry", "Mods")), "the player's own install is untouched");
});

test("manual edition repair keeps changed preferences and saves without restoring stale packages", async (t) => {
  const job = runInstall(t, FAR_CRY_MOD, { knownExe: "Far Cry/Bin32/FarCry.exe", extractArchive: extractMod });
  await job.run();
  job.write("games/far-cry/a-mod/system.cfg", "player input");
  job.write("games/far-cry/a-mod/Saves/slot1.sav", "last checkpoint");
  job.write("games/far-cry/a-mod/obsolete.dll", "removed");
  job.write("games/far-cry/a-mod/.playbound-addons.json", "{}");
  job.write("Far Cry/system.cfg", "new defaults");
  await job.run();
  assert.equal(fs.readFileSync(path.join(job.game, "system.cfg"), "utf8"), "player input");
  assert.equal(fs.readFileSync(path.join(job.game, "Saves/slot1.sav"), "utf8"), "last checkpoint");
  assert.equal(fs.readFileSync(path.join(job.dir, "Far Cry/system.cfg"), "utf8"), "new defaults");
  assert.ok(!fs.existsSync(path.join(job.game, "obsolete.dll")));
  assert.ok(!fs.existsSync(path.join(job.game, ".playbound-addons.json")));
  assert.equal(job.installed.length, 2);
});

test("manual edition repair accepts changed defaults and protects the existing install on a settings conflict", async (t) => {
  const job = runInstall(t, FAR_CRY_MOD, { knownExe: "Far Cry/Bin32/FarCry.exe", extractArchive: extractMod });
  await job.run();
  job.write("Far Cry/system.cfg", "new defaults");
  await job.run();
  assert.equal(fs.readFileSync(path.join(job.game, "system.cfg"), "utf8"), "new defaults");
  job.write("games/far-cry/a-mod/options.ini", "edited");
  job.write("Far Cry/options.ini/defaults", "folder in new release");
  await assert.rejects(job.run(), /existing edition is unchanged/);
  assert.equal(fs.readFileSync(path.join(job.game, "options.ini"), "utf8"), "edited");
  assert.equal(job.installed.length, 2);
});

test("another edition's copy is never used as the base when the recipe names a base root", async (t) => {
  const job = runInstall(t, FAR_CRY_MOD, {
    state: (dir) => ({ "far-cry": { dir: path.join(dir, "games/far-cry/vr"), editions: { vr: { dir: path.join(dir, "games/far-cry/vr") } } } }),
    picked: "Far Cry/Bin32", extractArchive: extractMod,
  });
  for (const file of ["Bin32/FarCry.exe", "Bin32/d3d9.dll", "FCData/data.pak"]) job.write(`games/far-cry/vr/${file}`);
  await job.run();
  assert.ok(!fs.existsSync(path.join(job.game, "Bin32", "d3d9.dll")));
  assert.ok(fs.existsSync(path.join(job.game, "FCData", "data.pak")));
});

test("a mod that lands in the wrong place is reported and its half-made copy removed", async (t) => {
  const job = runInstall(t, FAR_CRY_MOD, { knownExe: "Far Cry/Bin32/FarCry.exe", extractArchive: async () => {} });
  await assert.rejects(job.run(), /did not install completely/);
  assert.equal(fs.existsSync(job.game), false);
  assert.deepEqual(job.installed, []);
});

test("missing original game data stops the install before downloading or replacing an edition", async (t) => {
  const entry = { ...FAR_CRY_MOD, baseRootFiles: ["Bin32/FarCry.exe", "FCData/game.pak"] };
  const job = runInstall(t, entry, { picked: "Far Cry", extractArchive: extractMod });
  job.write("games/far-cry/a-mod/working.txt");
  await assert.rejects(job.run(), /FCData\/game.pak/);
  assert.deepEqual(job.downloaded, []);
  assert.ok(fs.existsSync(path.join(job.game, "working.txt")));
});

test("the old copy survives incomplete content and a successful retry stores the final path", async (t) => {
  const entry = {
    ...FAR_CRY_MOD, baseRootFiles: ["Bin32/FarCry.exe"],
    addons: [{ id: "missions", required: true, fileName: "missions.7z", dest: "Pack" }],
    expectedPaths: [...FAR_CRY_MOD.expectedPaths, "Pack/missions.vp"],
  };
  let complete = false;
  const job = runInstall(t, entry, {
    picked: "Far Cry", extractArchive: extractMod,
    processAddons: async (_entry, dir) => {
      fs.mkdirSync(path.join(dir, "Pack"));
      fs.writeFileSync(path.join(dir, "Pack/missions.vp"), complete ? "missions" : "");
    },
  });
  job.write("games/far-cry/a-mod/working.txt", "good");
  await assert.rejects(job.run(), /missions.vp has no content/);
  assert.equal(fs.readFileSync(path.join(job.game, "working.txt"), "utf8"), "good");
  assert.deepEqual(job.installed, []);
  assert.deepEqual(fs.readdirSync(path.dirname(job.game)), ["a-mod"]);
  complete = true;
  const result = await job.run();
  assert.equal(result.dir, job.game);
  assert.equal(job.installed[0].exe, path.join(job.game, "Bin32/FarCry.exe"));
  assert.equal(fs.readFileSync(path.join(job.game, "Pack/missions.vp"), "utf8"), "missions");
  assert.deepEqual(fs.readdirSync(path.dirname(job.game)), ["a-mod"]);
});

// Run both download functions so a successful fetch alone cannot satisfy the test.
function overlayDownload(t, { cached, upstream, publishedHash, unpinned = false }) {
  const crypto = require("node:crypto");
  const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "overlay-download-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const page = "https://www.moddb.com/mods/example/downloads/patch";
  const signed = "https://cdn.dbolical.com/patch.zip?token=private";
  const mirror = "https://cache.example.test/file?token=private";
  const hash = crypto.createHash("md5").update("correct").digest("hex");
  const attempts = [], requests = [], reports = [];
  const moddb = {
    ...require("./moddbDownload"),
    resolveModdbDownload: async (url) => {
      assert.equal(url, page);
      requests.push("resolve");
      return { url: signed, filename: "patch.zip", md5: publishedHash || hash };
    },
  };
  const scope = {
    fs, path, crypto, fsp: fs.promises,
    console: { log() {} }, sendProgress() {},
    app: { getPath: () => root }, getApiBase: () => "https://example.test",
    require: (id) => { assert.equal(id, "./services/moddbDownload"); return moddb; },
    fetch: async (url, opts) => {
      if (url.endsWith("/api/telemetry/downloads")) {
        reports.push(JSON.parse(opts.body));
        return { ok: true };
      }
      attempts.push(new URL(url).searchParams.get("artifactId"));
      const sources = [
        { type: "public", url: page },
        { type: "public", url: signed + "-expired" },
        ...(cached ? [{ type: "r2", url: mirror, sourceId: "cache" }] : []),
      ];
      return { ok: true, json: async () => ({ sources }) };
    },
    downloadTo: async (url, file) => {
      requests.push(url === mirror ? "cache" : "upstream");
      assert.ok(url === mirror || url === signed);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, url === mirror ? cached : upstream);
    },
  };
  const source = [fn("verifyChecksumMd5"), fn("downloadResilientArtifact"), fn("downloadOverlayStep"), "return downloadOverlayStep;"].join("\n");
  const download = new Function(...Object.keys(scope), source)(...Object.values(scope));
  const step = { url: page, fileName: "patch.zip", checksumMd5: unpinned ? null : hash };
  const run = () => download("example", { editionId: "id", versionLabel: "v2" }, { editionSlug: "mod" }, step, 1);
  return { run, requests, attempts, reports, page, root };
}

test("a valid cached patch needs no ModDB request and is looked up by exact edition", async (t) => {
  const job = overlayDownload(t, { cached: "correct" });
  await job.run();
  assert.deepEqual(job.requests, ["cache"]);
  assert.deepEqual(job.attempts, ["example--mod--extra-1--1-patch.zip"]);
  assert.equal(job.reports[0].sourceUrl, null);
  assert.equal(job.reports[0].result, "success");
});

test("an invalid mirror falls back to a fresh ModDB link, reporting only the permanent page", async (t) => {
  const job = overlayDownload(t, { cached: "bad", upstream: "correct" });
  await job.run();
  assert.deepEqual(job.requests, ["cache", "resolve", "upstream"]);
  assert.deepEqual(job.reports.map(r => r.result), ["checksum_failure", "success"]);
  assert.equal(job.reports[1].sourceUrl, job.page);
  assert.equal(job.reports[1].filename, "patch.zip");
  assert.doesNotMatch(JSON.stringify(job.reports), /private/);
});

test("a replaced ModDB patch stops before downloading the wrong release", async (t) => {
  const job = overlayDownload(t, { publishedHash: "1".repeat(32) });
  await assert.rejects(job.run(), /checksum changed/);
  assert.deepEqual(job.requests, ["resolve"]);
  assert.deepEqual(job.reports.map(r => r.result), ["checksum_failure"]);
});

test("legacy overlays still check the publisher hash and discard invalid downloads", async (t) => {
  const job = overlayDownload(t, { unpinned: true, upstream: "bad" });
  await assert.rejects(job.run(), /checksum mismatch/);
  assert.deepEqual(job.requests, ["resolve", "upstream"]);
  assert.deepEqual(job.reports.map(r => r.result), ["checksum_failure"]);
  assert.deepEqual(fs.readdirSync(path.join(job.root, "playbound-launcher")), []);
});

test("an installer that needs its final folder restores the previous edition on validation failure", async (t) => {
  let complete = false;
  const entry = { ...FAR_CRY_MOD, kind: "locate-then-nsis", baseRootFiles: ["Bin32/FarCry.exe"] };
  const job = runInstall(t, entry, {
    picked: "Far Cry",
    extractArchive: async (file, dest) => {
      assert.ok(dest === job.game || dest === path.join(job.game, "Mods"));
      if (complete) await extractMod(file, dest);
    },
  });
  job.write("games/far-cry/a-mod/working.txt", "previous");
  await assert.rejects(job.run(), /did not install completely/);
  assert.equal(fs.readFileSync(path.join(job.game, "working.txt"), "utf8"), "previous");
  assert.deepEqual(job.installed, []);
  assert.deepEqual(fs.readdirSync(path.dirname(job.game)), ["a-mod"]);
  complete = true;
  await job.run();
  assert.equal(job.installed[0].exe, path.join(job.game, "Bin32", "FarCry.exe"));
  assert.deepEqual(fs.readdirSync(path.dirname(job.game)), ["a-mod"]);
});

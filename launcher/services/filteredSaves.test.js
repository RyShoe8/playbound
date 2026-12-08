const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createSaveData } = require("./SaveData");
const { validateFilter, sanitizeXml, selectedFiles, copyFiltered, restoreFiltered, projectQuakeCvars, mergeQuakeCvars } = require("./filteredSaves");
const locations = require("./saveLocations");

const quakeRule = { file: "q3config.cfg", names: ["g_spScores1", "g_spAwards", "g_spVideos"] };
const quakeFilter = { directory: { requires: "quake-cvars", path: "{installDir}" }, files: [quakeRule.file], quakeCvars: [quakeRule] };
const jsonRule = { file: "config.json", fields: [{ path: ["campaign", "level"], type: "number" }, { path: ["campaign", "won"], type: "boolean" }] };
const jsonFilter = { directory: { requires: "json-fields", path: "{installDir}" }, files: [jsonRule.file], jsonFields: [jsonRule] };

test("projected reads cap allocation at MAX+1 even when a file grows after fstat", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-bounded-save-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const [filter, limit] of [[quakeFilter, 1024 * 1024], [jsonFilter, 2 * 1024 * 1024]]) {
    const source = path.join(root, filter.files[0]);
    await fs.writeFile(source, 'x');
    const stat = await fs.stat(source);
    let closed = false, maximum = 0, total = 0;
    const open = fs.open.bind(fs);
    const mock = t.mock.method(fs, 'open', async (file, flags) => {
      if (file !== source) return open(file, flags);
      const noFollow = require('node:fs').constants.O_NOFOLLOW;
      if (noFollow) assert.ok(flags & noFollow);
      return {
        stat: async () => stat,
        read: async (buffer, offset, length) => {
          maximum = Math.max(maximum, buffer.length);
          assert.ok(length <= limit + 1);
          const bytesRead = Math.min(length, 4096);
          buffer.fill(32, offset, offset + bytesRead);
          total += bytesRead;
          return { bytesRead, buffer };
        },
        close: async () => { closed = true; },
      };
    });
    try {
      await assert.rejects(copyFiltered(root, path.join(root, 'snapshot'), filter), /size limit/);
      assert.equal(maximum, limit + 1);
      assert.equal(total, limit + 1);
      assert.equal(closed, true);
      await assert.rejects(fs.stat(path.join(root, 'snapshot', filter.files[0])), { code: 'ENOENT' });
    } finally { mock.mock.restore(); }
  }
});

test("JSON field snapshots exclude identities and merge only progress without altering large destination IDs", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-json-fields-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, "game"); await fs.mkdir(game);
  const file = path.join(game, jsonRule.file);
  const source = '{"token":"source-secret","controls":{"jump":"space"},"campaign":{"level":3,"won":true}}';
  await fs.writeFile(file, source);
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot('fixture', 'official', game, { filter: jsonFilter });
  assert.equal(await fs.readFile(file, 'utf8'), source);
  const artifact = await fs.readFile(path.join(snap.dir, jsonRule.file));
  assert.equal(snap.bytes, artifact.length, 'snapshot bytes count projected content only');
  assert.deepEqual(JSON.parse(artifact), { campaign: { level: 3, won: true } });
  const destination = '{ "account":123456789012345678901, "token":"destination-secret", "campaign":{ "level":1, "won":false, "volume":0.5 } }\n';
  await fs.writeFile(file, destination);
  const result = await saves.restore('fixture', 'official', game, snap.id, { filter: jsonFilter });
  assert.equal(await fs.readFile(file, 'utf8'), destination.replace('"level":1', '"level":3').replace('"won":false', '"won":true'));
  assert.doesNotMatch(await fs.readFile(path.join(path.dirname(snap.dir), result.safetySnapshot, jsonRule.file), 'utf8'), /secret|account|volume/);
  await saves.restore('fixture', 'official', game, result.safetySnapshot, { filter: jsonFilter });
  assert.equal(await fs.readFile(file, 'utf8'), destination);
  await fs.writeFile(file, '{"token":"fresh-local","campaign":{}}');
  assert.equal((await saves.snapshot('fixture', 'official', game, { filter: jsonFilter })).status, 'no-saves');
  await saves.restore('fixture', 'official', game, snap.id, { filter: jsonFilter });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { token: 'fresh-local', campaign: { level: 3, won: true } });
  const before = await fs.readFile(file);
  for (const invalid of ['{"campaign":{"level":1,"level":2}}', '{"campaign":{"level":"wrong"}}', '{"campaign":']) {
    await fs.writeFile(path.join(snap.dir, jsonRule.file), invalid);
    await assert.rejects(saves.restore('fixture', 'official', game, snap.id, { filter: jsonFilter }));
    assert.deepEqual(await fs.readFile(file), before);
  }
});

test("projected JSON rules require exact files, unique typed leaf paths and a capability gate", () => {
  validateFilter(jsonFilter);
  for (const change of [ { directory: '{installDir}' }, { files: ['*.json'] }, { jsonFields: [] },
    { jsonFields: [jsonRule, jsonRule] }, { jsonFields: [{ ...jsonRule, fields: [{ path: ['*'], type: 'number' }] }] },
    { jsonFields: [{ ...jsonRule, fields: [{ path: ['__proto__'], type: 'string' }] }] },
    { jsonFields: [{ ...jsonRule, fields: [{ path: ['campaign'], type: 'number' }, { path: ['campaign', 'level'], type: 'number' }] }] },
    { xml: [{ file: jsonRule.file, element: 'x', attributes: [{ name: 'x', value: '' }] }] },
  ]) assert.throws(() => validateFilter({ ...jsonFilter, ...change }));
});

test("F2 BombSquad capability selector carries all 74 typed leaves through SaveData", async t => {
  const wave = require('../../platform/scripts/catalog-waves/cloud-completion-F2.deferred.json');
  const fixes = wave.operations.find(o => o.key === 'bombsquad').set['launcherInstall.fixes'];
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-json-f2-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = { platform: 'win32', localAppData: root, executable: path.join(root, 'BombSquad.exe'), fixes };
  const dir = locations.saveDirFor('bombsquad', ctx);
  assert.equal(dir, path.join(root, 'BombSquad'));
  const filter = locations.policyFor('bombsquad', ctx).filter;
  assert.equal(filter.directory.requires, 'json-fields');
  const rule = filter.jsonFields[0];
  assert.equal(rule.fields.length, 74);
  const source = { token: 'source-secret' };
  for (const field of rule.fields) {
    let obj = source;
    for (const key of field.path.slice(0, -1)) obj = obj[key] ||= {};
    obj[field.path.at(-1)] = field.type === 'boolean' ? true : 4.5;
    obj['Telnet Password'] = 'nested-secret';
  }
  await fs.mkdir(dir);
  const file = path.join(dir, rule.file);
  await fs.writeFile(file, JSON.stringify(source));
  const saves = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const snap = await saves.snapshot('bombsquad', 'official', dir, { filter });
  const projected = await fs.readFile(path.join(snap.dir, rule.file), 'utf8');
  assert.doesNotMatch(projected, /secret|token|Password/);
  await fs.writeFile(file, '{"token":"local-secret","Controls":{"jump":"space"}}');
  await saves.restore('bombsquad', 'official', dir, snap.id, { filter });
  const restored = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(restored.token, 'local-secret');
  assert.deepEqual(restored.Controls, { jump: 'space' });
  assert.deepEqual(restored.Campaigns, JSON.parse(projected).Campaigns);
});

test("JSON merge install failure rolls back destination tokens and settings byte-for-byte", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-json-rollback-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const from = path.join(root, 'incoming'), to = path.join(root, 'target');
  await fs.mkdir(from); await fs.mkdir(to);
  await fs.writeFile(path.join(from, jsonRule.file), '{"campaign":{"level":3}}');
  const original = '{ "token":"local-secret", "campaign":{"level":1}, "volume":0.2 }\n';
  await fs.writeFile(path.join(to, jsonRule.file), original);
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, 'rename', async (source, destination) => {
    if (source.includes('.pb-filter-stage-')) throw new Error('injected JSON install failure');
    return rename(source, destination);
  });
  await assert.rejects(restoreFiltered(from, to, jsonFilter), /injected JSON install failure/);
  assert.equal(await fs.readFile(path.join(to, jsonRule.file), 'utf8'), original);
});

test("Quake projection transfers only exact names, literal info strings and empty resets", () => {
  const source = '// generated\r\nunbindall\r\nbind SPACE "+moveup"\r\nseta password "private"\r\n' +
    'seta g_spScores1 "\\l0\\1\\l1\\2"\r\nseta g_spAwards "" // reset\r\nseta g_spScores10 "not selected"\r\n';
  assert.equal(projectQuakeCvars(source, quakeRule), 'seta g_spScores1 "\\l0\\1\\l1\\2"\nseta g_spAwards ""\n');
  const local = '\xef\xbb\xbf// local\r\nbind SPACE "say hello; quit"\r\nseta password "local-private"\r\nseta name "\xe9"\r\n' +
    'seta g_spScores1 "old"\r\nseta g_spVideos "keep missing incoming key"';
  const merged = mergeQuakeCvars(local, projectQuakeCvars(source, quakeRule), quakeRule);
  assert.equal(merged, local.replace('seta g_spScores1 "old"', 'seta g_spScores1 "\\l0\\1\\l1\\2"') + '\r\nseta g_spAwards ""\r\n');
  assert.doesNotMatch(projectQuakeCvars(merged, quakeRule), /private|bind|name/);
  assert.equal(projectQuakeCvars('seta password "no progress"', quakeRule), '');
});

test("Quake parser refuses malformed, ambiguous and executable custom config constructs", () => {
  for (const text of [
    'seta g_spScores1 "unterminated', 'seta g_spScores1 "one"; seta password "two"',
    'seta g_spScores1 "one"\nseta G_SPSCORES1 "two"', 'set g_spScores1 "one"', 'seta g_spScores1 unquoted',
    'exec other.cfg', 'vstr savedProgress', 'g_spScores1 "one"',
    '/* comment */ seta g_spScores1 "one"', 'seta g_spScores1 "one" garbage',
    'seta g_spScores1 "one\ncontinued"', 'seta g_spScores1 "a\0b"',
    'seta g_spScores1 "one"\nbind x "broken',
  ]) assert.throws(() => projectQuakeCvars(text, quakeRule), /Quake/);
  assert.throws(() => mergeQuakeCvars('exec external.cfg', 'seta g_spAwards ""', quakeRule), /Quake/);
  assert.throws(() => projectQuakeCvars(' '.repeat(1024 * 1024 + 1), quakeRule), /size limit/);
  assert.throws(() => validateFilter({ ...quakeFilter, directory: "{installDir}" }), /capability/);
  for (const quakeCvars of [[], [null], [{ ...quakeRule, names: [] }], [{ ...quakeRule, names: ["score", "SCORE"] }],
    [{ ...quakeRule, names: ["score*"] }], [{ ...quakeRule, file: "*.cfg" }], [quakeRule, quakeRule]]) {
    assert.throws(() => validateFilter({ ...quakeFilter, quakeCvars }));
  }
  assert.throws(() => validateFilter({ ...quakeFilter, files: ["*.cfg"] }));
  assert.throws(() => validateFilter({ ...quakeFilter, xml: [{ file: quakeRule.file, element: "x", attributes: [{ name: "x", value: "" }] }] }));
});

test("H2 resolves only capability-gated Windows OpenArena and snapshots all seven progression cvars", async t => {
  const wave = require('../../platform/scripts/catalog-waves/cloud-completion-H2.json');
  const fixes = wave.operations.find(o => o.key === 'openarena').set['launcherInstall.fixes'];
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-quake-h2-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = { platform: 'win32', appData: root, executable: path.join(root, 'openarena.exe'), fixes };
  const dir = locations.saveDirFor('openarena', ctx);
  assert.equal(dir, path.join(root, 'OpenArena', 'baseoa'));
  assert.equal(fixes.saves.win32.path.directory.requires, 'quake-cvars');
  assert.match(fixes.saves.win32.verified, /not gameplay tested/);
  for (const platform of ['linux', 'darwin']) assert.equal(locations.saveDirFor('openarena', { ...ctx, platform }), null);
  const override = wave.operations.find(o => o.key === 'openarena/omega').set.installConfig.playbound_installer.fixes;
  assert.equal(locations.saveDirFor('openarena', { ...ctx, fixes: require('./launchFixes/catalogFixes').mergeFixes(fixes, override) }), null);
  await fs.mkdir(dir, { recursive: true });
  const policy = locations.policyFor('openarena', ctx);
  const names = policy.filter.quakeCvars[0].names;
  assert.deepEqual(names, ['g_spScores1', 'g_spScores2', 'g_spScores3', 'g_spScores4', 'g_spScores5', 'g_spAwards', 'g_spVideos']);
  const progress = names.map(n => `seta ${n} "\\l0\\1"\n`).join('');
  await fs.writeFile(path.join(dir, 'q3config.cfg'), 'seta password "private"\nbind SPACE "+moveup"\n' + progress);
  const saves = createSaveData({ snapshotRoot: path.join(root, 'snapshots') });
  const snap = await saves.snapshot('openarena', 'official', dir, { filter: policy.filter });
  assert.equal(await fs.readFile(path.join(snap.dir, 'q3config.cfg'), 'utf8'), progress);
  await fs.writeFile(path.join(dir, 'q3config.cfg'), 'seta password "destination"\nbind SPACE "+attack"\n');
  await saves.restore('openarena', 'official', dir, snap.id, { filter: policy.filter });
  assert.equal(await fs.readFile(path.join(dir, 'q3config.cfg'), 'utf8'), 'seta password "destination"\nbind SPACE "+attack"\n' + progress);
});

test("Quake SaveData snapshots exclude credentials and restore/undo merge current local controls", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-quake-save-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, "game");
  await fs.mkdir(game);
  const config = path.join(game, quakeRule.file);
  const original = 'bind SPACE "+moveup"\nseta password "source-secret"\nseta g_spScores1 "\\l0\\1"\nseta g_spAwards ""\n';
  await fs.writeFile(config, original);
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("fixture", "official", game, { filter: quakeFilter });
  assert.equal(await fs.readFile(config, "utf8"), original);
  const projected = await fs.readFile(path.join(snap.dir, quakeRule.file), "utf8");
  assert.equal(snap.bytes, Buffer.byteLength(projected), 'snapshot bytes count projected cvars only');
  assert.doesNotMatch(projected, /secret|password|bind/);
  const local = 'bind SPACE "+attack"\nseta password "destination-secret"\nseta g_spScores1 "\\l0\\2"\nseta g_spVideos "\\tier1\\1"\n';
  await fs.writeFile(config, local);
  const restored = await saves.restore("fixture", "official", game, snap.id, { filter: quakeFilter });
  assert.equal(await fs.readFile(config, "utf8"), local.replace('\\l0\\2', '\\l0\\1') + 'seta g_spAwards ""\n');
  assert.ok(restored.safetySnapshot);
  assert.doesNotMatch(await fs.readFile(path.join(path.dirname(snap.dir), restored.safetySnapshot, quakeRule.file), "utf8"), /secret|password|bind/);
  await saves.restore("fixture", "official", game, restored.safetySnapshot, { filter: quakeFilter });
  assert.equal(await fs.readFile(config, "utf8"), local + 'seta g_spAwards ""\n');
  await fs.writeFile(path.join(snap.dir, quakeRule.file), 'seta g_spAwards "x"\nexec malicious.cfg');
  const before = await fs.readFile(config);
  await assert.rejects(saves.restore("fixture", "official", game, snap.id, { filter: quakeFilter }), /Quake/);
  assert.deepEqual(await fs.readFile(config), before);
});

test("Quake restore validates all configs before mutation and retains absent destination configs", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-quake-merge-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const incoming = path.join(root, "incoming"), target = path.join(root, "target");
  await fs.mkdir(incoming); await fs.mkdir(target);
  const second = { ...quakeRule, file: "other.cfg" };
  const filter = { ...quakeFilter, files: [quakeRule.file, second.file], quakeCvars: [quakeRule, second] };
  await fs.writeFile(path.join(incoming, quakeRule.file), 'seta g_spAwards "new"\n');
  await fs.writeFile(path.join(target, quakeRule.file), 'seta password "local"\nseta g_spAwards "old"\n');
  await fs.writeFile(path.join(target, second.file), 'seta password "other-local"\n');
  await restoreFiltered(incoming, target, filter);
  assert.equal(await fs.readFile(path.join(target, second.file), "utf8"), 'seta password "other-local"\n');
  await fs.writeFile(path.join(incoming, second.file), 'seta g_spAwards "new"\n');
  await fs.writeFile(path.join(target, second.file), 'exec unknown.cfg\n');
  const before = await fs.readFile(path.join(target, quakeRule.file));
  await assert.rejects(restoreFiltered(incoming, target, filter), /Quake/);
  assert.deepEqual(await fs.readFile(path.join(target, quakeRule.file)), before);
  assert.equal(await fs.readFile(path.join(target, second.file), "utf8"), 'exec unknown.cfg\n');
});

test("Quake install failure rolls back complete local config including credentials", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-quake-rollback-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const incoming = path.join(root, "incoming"), target = path.join(root, "target");
  await fs.mkdir(incoming); await fs.mkdir(target);
  await fs.writeFile(path.join(incoming, quakeRule.file), 'seta g_spAwards "new"\n');
  const original = 'seta password "local-private"\nseta g_spAwards "old"\n';
  await fs.writeFile(path.join(target, quakeRule.file), original);
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, "rename", async (from, to) => {
    if (from.includes('.pb-filter-stage-')) throw new Error("injected install failure");
    return rename(from, to);
  });
  await assert.rejects(restoreFiltered(incoming, target, quakeFilter), /injected install failure/);
  assert.equal(await fs.readFile(path.join(target, quakeRule.file), "utf8"), original);
});

test("recursive filters never inspect unrelated shared-root directories", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-prefix-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ["Publisher/Game/Saves/slot/deep", "Publisher/Other", "Private"]) {
    await fs.mkdir(path.join(root, name), { recursive: true });
  }
  for (const name of ["Publisher/Game/Saves/direct.sav", "Publisher/Game/Saves/slot/deep/progress.sav", "Private/secret.sav"]) {
    await fs.writeFile(path.join(root, name), "fixture");
  }
  const read = fs.readdir.bind(fs);
  t.mock.method(fs, "readdir", async (dir, options) => {
    if (["Private", "Other"].includes(path.basename(dir))) throw Object.assign(new Error("unrelated access"), { code: "EACCES" });
    return read(dir, options);
  });
  assert.deepEqual((await selectedFiles(root, { files: ["Publisher/Game/Saves/**/*.sav"] })).sort(), [
    "Publisher/Game/Saves/direct.sav", "Publisher/Game/Saves/slot/deep/progress.sav",
  ]);
  assert.deepEqual(await selectedFiles(root, { files: ["Publisher/Gam?/Saves/**/deep/*.sav"] }), [
    "Publisher/Game/Saves/slot/deep/progress.sav",
  ]);
});

test("sync timestamps ignore unrelated game files and logs", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-sync-filter-"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.mkdir(path.join(root, "profiles"));
  await fs.writeFile(path.join(root, "profiles", "progress.sav"), "progress");
  await fs.utimes(path.join(root, "profiles", "progress.sav"), 1000, 1000);
  await fs.writeFile(path.join(root, "recent.log"), "not progress");
  const { newestMtime } = require("./CloudSaves");
  const filter = { files: ["profiles/*.sav"] };
  assert.equal(await newestMtime(fs, path, root, { filter }), new Date(1000000).toISOString());
  await fs.rm(path.join(root, "profiles", "progress.sav"));
  assert.equal(await newestMtime(fs, path, root, { filter }), null);
});

const xml = { file: "players.xml", element: "player", attributes: [{ name: "saved-token", value: "" }, { name: "saved-session", value: "false" }] };
test("XML sanitizing preserves progress and escaped names, clears every player's session", () => {
  const result = sanitizeXml('<players><player name="A &amp; B" saved-token="secret" saved-session="true"><story score="123"/></player><player saved-token="other"/></players>', xml);
  assert.doesNotMatch(result, /secret|other/);
  assert.match(result, /score="123"/);
  assert.match(result, /A &amp; B/);
  assert.equal((result.match(/saved-session="false"/g) || []).length, 2);
  for (const bad of ['<players><player></players>', '<!DOCTYPE players><players/>', '<players/>']) assert.throws(() => sanitizeXml(bad, xml));
});
test("filters reject traversal and XML wildcard rules", () => {
  for (const file of ["../save", "/save", "a//b", "C:/save", "a\\b"]) assert.throws(() => validateFilter({ files: [file] }));
  assert.throws(() => validateFilter({ files: ["*.xml"], xml: [{ ...xml, file: "*.xml" }] }));
});
test("filtered backup and restore preserve logs/assets, sanitize copies and remain undoable", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, "game");
  await fs.mkdir(path.join(game, "profiles", "player"), { recursive: true });
  await fs.writeFile(path.join(game, "profiles", "player", "progress.level"), "old");
  await fs.writeFile(path.join(game, "profiles", "chat.log"), "private chat");
  await fs.writeFile(path.join(game, "game.exe"), "asset");
  const players = '<players><player saved-token="secret" saved-session="true"><story score="123"/></player></players>';
  await fs.writeFile(path.join(game, "players.xml"), players);
  const filter = { directory: "{installDir}", files: ["profiles/*/*.level", "players.xml"], xml: [xml] };
  const saves = createSaveData({ snapshotRoot: path.join(root, "snapshots") });
  const snap = await saves.snapshot("game", "edition", game, { filter });
  assert.equal(snap.files, 2);
  assert.equal(await fs.readFile(path.join(game, "players.xml"), "utf8"), players);
  assert.doesNotMatch(await fs.readFile(path.join(snap.dir, "players.xml"), "utf8"), /secret/);
  assert.doesNotMatch(await fs.readFile(path.join(snap.dir, ".playbound-snapshot.json"), "utf8"), /source/);
  await fs.writeFile(path.join(game, "profiles", "player", "progress.level"), "new");
  const result = await saves.restore("game", "edition", game, snap.id, { filter });
  assert.equal(await fs.readFile(path.join(game, "profiles", "player", "progress.level"), "utf8"), "old");
  assert.equal(await fs.readFile(path.join(game, "profiles", "chat.log"), "utf8"), "private chat");
  assert.equal(await fs.readFile(path.join(game, "game.exe"), "utf8"), "asset");
  assert.ok(result.safetySnapshot);
  await saves.restore("game", "edition", game, result.safetySnapshot, { filter });
  assert.equal(await fs.readFile(path.join(game, "profiles", "player", "progress.level"), "utf8"), "new");
  assert.equal(locations.saveDirFor("game", { installDir: game, fixes: { saves: { path: filter, verified: "Source-confirmed community rollout" } } }), game);
  assert.equal(locations.saveDirFor("game", { fixes: { saves: false } }), null);
  const before = await fs.readFile(path.join(game, "players.xml"), "utf8");
  await fs.writeFile(path.join(snap.dir, "players.xml"), "<bad>");
  await assert.rejects(saves.restore("game", "edition", game, snap.id, { filter }));
  assert.equal(await fs.readFile(path.join(game, "players.xml"), "utf8"), before);
});
test("nested selection skips links and refuses empty restores", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-filter-empty-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dest = path.join(root, "dest");
  await fs.mkdir(dest);
  await fs.writeFile(path.join(dest, "progress.sav"), "keep");
  const filter = { files: ["*.sav"] };
  assert.deepEqual(await selectedFiles(path.join(root, "missing"), filter), []);
  await assert.rejects(restoreFiltered(root, dest, filter), /no matching/);
  assert.equal(await fs.readFile(path.join(dest, "progress.sav"), "utf8"), "keep");
  const outside = path.join(root, "outside");
  const incoming = path.join(root, "incoming");
  await fs.mkdir(outside);
  await fs.mkdir(path.join(incoming, "linked"), { recursive: true });
  await fs.writeFile(path.join(outside, "progress.sav"), "private");
  await fs.writeFile(path.join(incoming, "linked", "progress.sav"), "replacement");
  await fs.symlink(outside, path.join(dest, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.deepEqual(await selectedFiles(dest, { files: ["linked/*.sav"] }), []);
  await assert.rejects(restoreFiltered(incoming, dest, { files: ["linked/*.sav"] }), /Symlink/);
  assert.equal(await fs.readFile(path.join(outside, "progress.sav"), "utf8"), "private");
});

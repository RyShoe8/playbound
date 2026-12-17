const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { resolveSwos } = require("./gogSwos");

test("SWOS starts GOG's configured game, never a bare DOSBox prompt", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "PB SWOS "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "DOSBOX"));
  const binary = path.join(root, "DOSBOX", "DOSBox.exe");
  const base = path.join(root, "dosbox_SWOS.conf");
  const single = path.join(root, "dosbox_SWOS_single.conf");
  for (const f of [binary, base, path.join(root, "dosbox_SWOS_setup.conf")]) fs.writeFileSync(f, "");
  assert.throws(() => resolveSwos(binary), /repair/);
  fs.writeFileSync(single, "");
  const task = { binary, cwd: root, args: ["-conf", base, "-conf", single, "-noconsole", "-c", "exit"] };
  assert.deepEqual(resolveSwos(binary), task);
  assert.deepEqual(resolveSwos(path.join(root, "ENGLISH.EXE")), task);
  assert.equal(resolveSwos(path.join(root, "SWOS2020.exe")), null);
});

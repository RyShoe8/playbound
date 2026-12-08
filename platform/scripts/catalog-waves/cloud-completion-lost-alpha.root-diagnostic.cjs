// Diagnostic only: proves why the old marker recipe must remain withdrawn.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { saveDirFor } = require('../../../launcher/services/saveLocations');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-la-root-diagnostic-'));
try {
  fs.mkdirSync(path.join(root, 'bins'));
  const mappings = '$app_data_root$ = true|false|$fs_root$|appdata\\\n$game_saves$ = true|false|$app_data_root$|savedgames\\';
  for (const dir of [root, path.join(root, 'bins')]) fs.writeFileSync(path.join(dir, 'fsgame.ltx'), mappings);
  const result = saveDirFor('source-review-fixture', {
    platform: 'win32', exeDir: path.join(root, 'bins'),
    executable: path.join(root, 'bins', 'XR_3DA.exe'),
    fixes: { saves: { win32: {
      path: { directory: { ancestor: '{exeDir}', marker: 'fsgame.ltx', child: 'appdata/savedgames', maxParents: 1 }, files: ['*.sav', '*.dds'] },
      verified: 'Diagnostic fixture only; not gameplay tested',
    } } },
  });
  assert.equal(result, path.join(root, 'bins', 'appdata', 'savedgames'));
  assert.notEqual(result, path.join(root, 'appdata', 'savedgames'));
  console.log('PASS: duplicate shipped markers reproduce wrong bins root; recipe remains disabled.');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

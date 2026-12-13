const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('native wheel, touch and flightstick choices deactivate mapping without writing pad settings', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const begin = source.indexOf('async function applyControllerConfig(');
  let deactivated = 0;
  let watchCancelled = 0;
  const context = vm.createContext({
    cancelStoreControlsWatch: () => watchCancelled++,
    gamepadBridge: { deactivatePlayBoundControls: () => deactivated++ },
    notifyPlayBoundControlsState: active => assert.equal(active, false),
    // Other dependencies are deliberately absent: reaching config writers or
    // mapper activation instead of returning fails this regression.
  });
  vm.runInContext(source.slice(begin, source.indexOf('\n}', begin) + 2), context);
  for (const inputMode of ['wheel', 'touch', 'flightstick']) {
    assert.equal(await context.applyControllerConfig('fixture', 'unused', { inputMode }), false);
  }
  assert.equal(deactivated, 3);
  // A new launch takes control ownership away from the previous store game's
  // watcher but must not stop it: that watcher still records the game's exit
  // telemetry when it closes.
  assert.equal(context.cancelStoreControlsWatch, null);
  assert.equal(watchCancelled, 0);
});

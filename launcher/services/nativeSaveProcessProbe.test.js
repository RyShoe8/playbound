const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertNativeProcessClosed } = require('./nativeSaveProcessProbe');
test('process checks yield to the event loop and reject external starts at the next boundary', async () => {
  let running = false, ticks = 0;
  const run = (command, args, options, done) => {
    assert.equal(command, 'tasklist'); assert.equal(options.shell, false); assert.equal(options.timeout, 5000);
    setImmediate(() => { ticks++; done(null, running ? 'julius.exe 42' : 'No tasks'); });
  };
  const runtime = { platform: 'win32', executable: '/game/julius.exe' };
  const first = assertNativeProcessClosed(runtime, { run }); assert.equal(ticks, 0); await first;
  running = true; await assert.rejects(assertNativeProcessClosed(runtime, { run }), /Close the game/);
  assert.equal(ticks, 2);
});
test('process probe errors fail closed; only definitive Unix absence succeeds', async () => {
  const check = (platform, error, stdout = '') => assertNativeProcessClosed({ platform, executable: '/game/julius' }, {
    run: (_c, _a, _o, done) => setImmediate(() => done(error, stdout)),
  });
  await check('linux', { code: 1 });
  await assert.rejects(check('linux', null));
  await assert.rejects(check('linux', { code: 1, killed: true }));
  await assert.rejects(check('linux', { code: 'ENOENT' }));
  await assert.rejects(check('win32', { code: 1 }));
});

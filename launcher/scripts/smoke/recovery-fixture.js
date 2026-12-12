const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

module.exports = root => {
  const settingsFile = path.join(root, 'settings.json');
  const settings = JSON.parse(fs.readFileSync(settingsFile));
  settings.graphicsEnhancements = { 'smoke-fixture:*': true, 'smoke-fixture:community': true };
  settings.recoveryTestPreference = 'keep';
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
  let attempts = 0;
  const children = new Set();
  // Only process creation is substituted. Real tracking/classification, prompts,
  // settings storage, save-operation guards and telemetry calls run in main.js.
  require('../../services/GameLauncher').spawnGame = () => {
    const fail = ++attempts <= 2;
    // Starting another Electron runtime can exceed the early-exit window on
    // a busy laptop. A native shell exits immediately without that bootstrap.
    const command = fail ? (process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : '/bin/sh') : process.execPath;
    const args = fail ? (process.platform === 'win32' ? ['/d', '/c', 'exit', '17'] : ['-c', 'exit 17'])
      : ['-e', 'setTimeout(() => process.exit(0), 3500)'];
    const child = spawn(command, args, {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    children.add(child);
    child.once('exit', () => children.delete(child));
    return child;
  };
  require('electron').app.on('before-quit', () => { for (const child of children) child.kill(); });
  const telemetry = require('../../telemetry');
  const create = telemetry.createTelemetry;
  telemetry.createTelemetry = options => {
    const client = create(options);
    for (const name of ['launchAttempted', 'launchFailed', 'editionLaunched']) {
      const original = client[name].bind(client);
      client[name] = data => {
        fs.appendFileSync(path.join(root, 'recovery-events.jsonl'), JSON.stringify({ name, data }) + '\n');
        return original(data);
      };
    }
    return client;
  };
};

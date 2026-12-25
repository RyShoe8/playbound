const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  globalSetup: require.resolve('./scripts/sync-shared-ui'),
  testDir: './scripts/smoke',
  // A cold Electron launch on shared Intel Mac runners can take 20–30s
  // before the multi-screen scenarios even begin, and the longest scenario has
  // passed 180s. Keep assertion limits intact.
  timeout: process.platform === "darwin" && process.env.GITHUB_ACTIONS ? 420000 : 60000,
  expect: { timeout: 15000 },
  workers: 1,
  retries: 0,
  // The github reporter turns a failing test into a public annotation, so a CI failure says which test and why.
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : [['list']],
  outputDir: 'test-results',
});

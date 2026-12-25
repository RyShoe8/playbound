// Options for every evidence picture. Shared Mac runners can take longer than
// Playwright's 30s limit to draw a long page, so give them more time. Decorative
// motion is frozen. A picture proves nothing by itself: assertions stay in tests.
const slowRunner = process.platform === "darwin" && process.env.GITHUB_ACTIONS;
module.exports = path => ({path, animations: "disabled", timeout: slowRunner ? 90000 : 30000});

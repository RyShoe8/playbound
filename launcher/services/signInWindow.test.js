"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { nextStep } = require("./signInWindow");
const SITE = "https://playbound.club";
const step = (url) => nextStep(url, SITE, (raw) => raw.startsWith("playbound://link?code=") ? { code: "x" } : null);

test("sign-in stays in the launcher window, apart from Google", () => {
  for (const [url, want] of [
    [SITE + "/login", "stay"], [SITE + "/signup?launcher=1", "stay"], ["playbound://link?code=abc", "link"],
    ["https://accounts.google.com/o/oauth2/v2/auth", "google"], ["https://discord.com/oauth2/authorize", "stay"],
    [SITE + "/launcher/discord-linked?discord=linked", "discord"], ["https://playbound.club.evil.example/login", "outside"],
    ["https://notdiscord.com/", "outside"], ["nonsense", "block"],
  ]) assert.equal(step(url), want, url);
});

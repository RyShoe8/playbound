const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { staysInside, browserPlayUrl, siteAction, accountHeaders, PAGE_CSS } = require("./webPages");
const SITE = "https://playbound.club";

test("instant play requires a browser game, not a store, hybrid, installer or paid package", () => {
  const game = {kind:"external", url:"https://example.org/play", browserPlayable:true, launchMethods:["browser"]};
  assert.equal(browserPlayUrl(game), game.url);
  assert.equal(browserPlayUrl({...game, partyLaunchable:false}), game.url);
  for (const change of [
    {browserPlayable:false, launchMethods:[]}, {launchMethods:["install", "browser"]}, {kind:"direct-zip"},
    {multiPassExclusive:true}, {accessTier:"VALUE"}, {url:"steam://install/42"}, {url:"https://store.example/game.exe"},
    {url:"http://example.org/"}, {url:"https://name:password@example.org/"}, {url:null},
  ]) assert.equal(browserPlayUrl({...game,...change}), null);
});

test("web pages stay in the launcher, other apps and downloads do not", () => {
  for (const url of [SITE + "/multi-pass", "https://checkout.stripe.com/c/pay/1", "https://billing.stripe.com/p/1", "https://store.steampowered.com/app/1", "http://localhost:3000/x"])
    assert.equal(staysInside(url, url.startsWith("http:") ? "http://localhost:3000" : SITE), true, url);
  for (const url of ["http://example.com", "steam://run/1", "mailto:a@example.com", "file:///etc/passwd", "javascript:alert(1)", "https://user:pw@example.com",
    "https://accounts.google.com/o/oauth2", "https://discord.gg/abc", "https://canary.discord.com/app", SITE + "/launcher/auth?from=app", "https://example.com/setup.EXE", "nonsense", null])
    assert.equal(staysInside(url, SITE), false, String(url));
  assert.equal(staysInside("https://notdiscord.com/", SITE), true);
});

test("PlayBound pages hand sign-in and hosting returns to the launcher", () => {
  assert.deepEqual(siteAction(SITE + "/login?callbackUrl=%2Fmulti-pass%3Fseats%3D8%23pass", SITE), { type: "sign-in", back: SITE + "/multi-pass?seats=8#pass" });
  assert.deepEqual(siteAction(SITE + "/login?callbackUrl=https%3A%2F%2Fevil.example", SITE), { type: "sign-in", back: SITE });
  assert.deepEqual(siteAction(SITE + "/hosting?checkout=returned", SITE), { type: "servers" });
  assert.deepEqual(siteAction(SITE + "/hosting/servers?software=return", SITE), { type: "servers" });
  assert.equal(siteAction(SITE + "/multi-pass?checkout=success", SITE), null);
  assert.equal(siteAction("https://evil.example/login", SITE), null);
});

test("only PlayBound's own pages use the launcher account", () => {
  const ask = (url, origin, token = "secret") => accountHeaders({ url, frame: origin && { origin }, requestHeaders: { A: "1" } }, SITE, token).Authorization;
  assert.equal(ask(SITE + "/api/multi-pass/me", SITE), "Bearer secret");
  assert.equal(ask(SITE + "/api/multi-pass/me", "https://evil.example"), undefined);
  assert.equal(ask("https://evil.example/api/x", SITE), undefined);
  assert.equal(ask(SITE + "/api/multi-pass/me", null), undefined);
  assert.equal(ask(SITE + "/api/multi-pass/me", SITE, ""), undefined);
});

test("the website parts hidden in the launcher still exist", () => {
  const source = path.join(__dirname, "../../platform/src");
  const text = ["components/new/NewSiteShell.tsx", "app/warm-preview.css"].map((file) => fs.readFileSync(path.join(source, file), "utf8")).join("\n");
  for (const [, name] of PAGE_CSS.matchAll(/\.([\w-]+)/g)) assert.ok(text.includes(name), name);
});

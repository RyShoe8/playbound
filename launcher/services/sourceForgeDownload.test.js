const test = require("node:test");
const assert = require("node:assert/strict");
const { sourceForgeRedirect } = require("./sourceForgeDownload");
const current = "https://sourceforge.net/projects/gemrb/files/Releases/game.zip/download";
const target = "https://downloads.sourceforge.net/project/gemrb/Releases/game.zip?ts=fresh&amp;use_mirror=example";
const page = (url = target) => new Response(`<meta http-equiv="refresh" content="5; url=${url}">`, { headers: { "content-type": "text/html" } });
test("resolves only the current official file and decodes its fresh query", async () => {
  assert.equal(await sourceForgeRedirect(page(), current), target.replace("&amp;", "&"));
});
test("leaves binary bodies untouched", async () => {
  const r = new Response("binary", { headers: { "content-type": "application/zip" } });
  assert.equal(await sourceForgeRedirect(r, current), null);
  assert.equal(await r.text(), "binary");
});
test("does not parse unrelated or lookalike sites", async () => {
  for (const url of ["https://evil.test/a", "https://sourceforge.net.evil.test/a"]) {
    const r = page(); assert.equal(await sourceForgeRedirect(r, url), null); assert.equal(r.bodyUsed, false);
  }
});
test("rejects remote redirects and different archive paths", async () => {
  for (const url of ["https://evil.test/project/gemrb/Releases/game.zip", "https://downloads.sourceforge.net/project/gemrb/other.zip", "http://downloads.sourceforge.net/project/gemrb/Releases/game.zip", "https://user:pass@downloads.sourceforge.net/project/gemrb/Releases/game.zip"]) {
    await assert.rejects(sourceForgeRedirect(page(url), current));
  }
});
test("bounds the HTML body and refuses pages without a file redirect", async () => {
  await assert.rejects(sourceForgeRedirect(new Response("x".repeat(262145), { headers: { "content-type": "text/html" } }), current), /size limit/);
  await assert.rejects(sourceForgeRedirect(new Response("<html>Unavailable</html>", { headers: { "content-type": "text/html" } }), current), /did not supply/);
});

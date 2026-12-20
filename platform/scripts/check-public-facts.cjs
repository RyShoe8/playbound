/** Anonymous HTML and Markdown checks for the OpenRA pilot. Pass the staging origin. */
const assert = require("node:assert/strict");
const origin = new URL(process.argv[2] || "http://127.0.0.1:3000");

async function read(path) {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(60000) });
  assert.equal(response.status, 200, path);
  return response.text();
}

async function check(path, required) {
  const html = await read(path);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  assert.ok(canonical && new URL(canonical).pathname === path, path + " canonical");
  const body = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.match(body, /<h1\b/);
  for (const needle of required) assert.ok(body.includes(needle), path + " missing " + needle);
  console.log("PASS", path);
  return html;
}

async function main() {
  const game = await check("/games/openra", ['id="edition-comparison"', 'scope="row"', '/games/openra/editions/combined-arms']);
  await check("/games/openra/editions/combined-arms", ['id="edition-requirements"', '/games/openra#edition-comparison']);
  await check("/mods/openra-combined-arms", ['id="mod-requirements"', '/games/openra']);
  await check("/standards", ['id="catalog-evidence"']);
  const markdown = await read("/games/openra.md");
  assert.match(markdown, /## Edition differences/);
  assert.ok(markdown.includes("/games/openra/editions/combined-arms"));
  console.log("PASS /games/openra.md");
  const guides = ["/play-with-friends/openra"];
  if (game.includes('href="/games/openra/install"')) guides.push("/games/openra/install");
  for (const path of guides) {
    const html = await check(path, ['id="step-1"']);
    const graphs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)]
      .flatMap(match => JSON.parse(match[1])["@graph"] ?? []);
    const how = graphs.find(item => item["@type"] === "HowTo");
    assert.ok(how?.step?.length, path + " missing steps");
    for (const step of how.step) {
      const url = new URL(step.url);
      assert.equal(url.pathname, path);
      assert.ok(html.includes('id="' + url.hash.slice(1) + '"'));
    }
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });

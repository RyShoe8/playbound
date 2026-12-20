/** Read-only staging checks. Input is a reviewed JSON manifest, never live user paths. */
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const [origin, file, mode] = process.argv.slice(2);
async function main() {
  assert.ok(!mode || mode === "--preview");
  const items = JSON.parse(readFileSync(file,"utf8"));
  assert.ok(Array.isArray(items) && items.length);
  const maps = new Map();
  async function read(path) {
    const url = new URL(path, origin);
    assert.equal(url.origin, new URL(origin).origin);
    return fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60000) });
  }
  let errors = 0;
  for (const {path,status,canonical,redirect,anchors=[],links=[],schemaTypes=[],parentGame,forbidden=[],sitemap,indexable=true} of items) {
    try {
      const response = await read(path);
      assert.equal(response.status,status);
      if (redirect) assert.equal(new URL(response.headers.get("location"),origin).href,new URL(redirect,origin).href);
      if (status === 200) {
        const html = await response.text();
        for (const marker of forbidden) {
          assert.ok(marker && !html.includes(marker), "restricted fixture found in response");
        }
        const body = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
        const tags = [...body.matchAll(/<link rel="canonical" href="([^"]+)"/gi)];
        assert.equal(tags.length,1,"canonical count");
        assert.equal(new URL(tags[0][1]).pathname,canonical ?? path.split("?")[0]);
        assert.equal(/<meta name="robots" content="[^"]*noindex/i.test(body) || /noindex/i.test(response.headers.get("x-robots-tag") || ""),mode === "--preview" || !indexable,"robots directive");
        assert.equal((body.match(/<h1\b/gi) || []).length,1,"heading count");
        assert.match(body, /<title>[^<]*\S[^<]*<\/title>/i, "missing page title");
        for (const id of anchors) assert.ok(body.includes('id="' + id + '"'),id);
        for (const href of links) assert.ok(body.includes('href="' + href + '"'),href);
        const nodes = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/gi)]
          .flatMap(match => {
            const block = JSON.parse(match[1]);
            return block["@graph"] ?? block;
          });
        for (const type of schemaTypes) {
          const node = nodes.find(item => [item["@type"]].flat().includes(type));
          assert.ok(node, "missing schema " + type);
          if (type === "BreadcrumbList") {
            assert.ok(node.itemListElement?.length >= 2, "incomplete breadcrumb trail");
            node.itemListElement.forEach((item, index) => {
              assert.equal(item.position, index + 1);
              assert.ok(item.name?.trim(), "empty breadcrumb");
            });
          }
          if (type === "VideoGame") {
            assert.ok(node.name?.trim(), "empty game name");
            if (parentGame) {
              const parent = node.isBasedOn ?? node.isPartOf;
              assert.equal(parent?.["@id"], new URL(parentGame + "#game", tags[0][1]).href, "parent identity");
            }
            assert.equal(new URL(node["@id"]).pathname, canonical ?? path.split("?")[0], "game identity");
          }
        }
      }
      if (sitemap) {
        if (!maps.has(sitemap)) {
          const response = await read(sitemap);
          assert.equal(response.status,200);
          maps.set(sitemap,new Set([...((await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g))].map(m=>new URL(m[1]).pathname)));
        }
        assert.equal(maps.get(sitemap).has(path),status === 200 && indexable && (!canonical || canonical === path),"sitemap membership");
      }
      console.log("PASS",path);
    } catch (e) { errors++; console.error("FAIL",path,e.message); }
  }
  if (errors) process.exitCode = 1;
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});

/** Read-only release guard: canonical URLs, schema, private-page robots and retired preview redirects. */
const assert = require('node:assert/strict');
const origin = new URL(process.argv[2] || 'https://playbound.club').origin;
const pages = ['/', '/discover', '/games/openra', '/games/openra/editions/combined-arms', '/mods', '/mods/openra-combined-arms', '/multiplayer', '/events', '/events/create', '/hosting', '/hosting/basic', '/hosting/pro', '/hosting/extreme', '/editions', '/guides/retroarch-netplay', '/developer', '/developers', '/launcher', '/controls', '/connect', '/weekly', '/guides', '/blog', '/collections', '/standards', '/about', '/friends', '/library'];
let eventDetailPath;
const privatePages = new Set(['/developer', '/friends', '/library']);
const requiredTypes = { '/discover': ['ItemList', 'BreadcrumbList'], '/games/openra': ['VideoGame', 'Review', 'FAQPage'], '/events': ['CollectionPage', 'BreadcrumbList'], '/events/create': ['WebPage', 'BreadcrumbList'], '/launcher': ['SoftwareApplication'], '/weekly': ['CollectionPage', 'ItemList'], '/standards': ['FAQPage'], '/about': ['AboutPage'] };
function attributes(html) {
  return [...html.matchAll(/<(?:meta|link)\b[^>]*>/g)].map(m => Object.fromEntries([...m[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map(a => [a[1], a[2]])));
}
async function checkRedirect(path, target) {
  const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(90000) });
  if (response.status === 308) {
    assert.equal(new URL(response.headers.get('location'), origin).href, origin + target, `${path}: redirect destination`);
  } else {
    // Next's partial prerendering may already have sent the shell (HTTP 200).
    // permanentRedirect then emits an instant HTML redirect, not a second page.
    // https://developers.google.com/search/docs/crawling-indexing/301-redirects
    assert.equal(response.status, 200, `${path}: expected permanent redirect`);
    const tags = attributes(await response.text());
    const refresh = tags.find(t => t['http-equiv'] === 'refresh')?.content?.replace(/&amp;/g, '&');
    assert.equal(refresh, `0;url=${target}`, `${path}: missing instant redirect`);
    assert.ok(!tags.some(t => t.rel === 'canonical' && t.href === origin + path.split('?')[0]), `${path}: redirect must not declare the duplicate canonical`);
  }
  console.log(`PASS ${path} → ${target}`);
}
async function sitemapUrls(url, seen = new Set()) {
  assert.equal(new URL(url).origin, origin, 'Sitemap must stay on the configured host');
  assert.ok(!seen.has(url), `Sitemap cycle: ${url}`);
  seen.add(url);
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  assert.equal(response.status, 200, `${url}: sitemap status`);
  const xml = await response.text();
  const locations = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1].replace(/&amp;/g, '&'));
  if (!xml.includes('<sitemapindex')) return locations;
  const urls = [];
  for (const location of locations) urls.push(...await sitemapUrls(location, seen));
  return urls;
}
async function check(path) {
  const [page, legacy] = await Promise.all([
    fetch(origin + path, { signal: AbortSignal.timeout(90000) }),
    fetch(origin + '/new' + (path === '/' ? '' : path), { redirect: 'manual', signal: AbortSignal.timeout(90000) }),
  ]);
  assert.equal(page.status, 200, `${path}: page status`);
  assert.equal(legacy.status, 308, `${path}: retired preview must redirect permanently`);
  assert.equal(new URL(legacy.headers.get('location'), origin).href, origin + path, `${path}: redirect destination`);
  assert.equal(page.headers.get('x-robots-tag'), null, `${path}: preview noindex header must be gone`);
  const html = await page.text();
  if (path === "/events") eventDetailPath = html.match(/href="(\/events\/[a-f0-9]{24})"/)?.[1];
  assert.match(html, /<title>[^<]+<\/title>/, `${path}: missing title`);
  const tags = attributes(html);
  const robots = tags.find(t => t.name === 'robots')?.content || '';
  if (privatePages.has(path)) assert.match(robots, /noindex/, `${path}: private page must stay noindex`);
  else {
    assert.doesNotMatch(robots, /noindex/, `${path}: public page blocked`);
    const canonical = tags.find(t => t.rel === 'canonical')?.href;
    assert.ok(canonical, `${path}: missing canonical`);
    assert.equal(new URL(canonical).href, origin + path, `${path}: canonical changed`);
    assert.ok(tags.find(t => t.name === 'description')?.content, `${path}: missing description`);
    assert.ok(tags.find(t => t.property === 'og:title')?.content, `${path}: missing social metadata`);
  }
  const graphs = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  const types = graphs.flatMap(s => (s['@graph'] || [s]).flatMap(n => n['@type'] || []));
  for (const type of ['Organization', 'Person', 'WebSite', ...(requiredTypes[path] || [])]) assert.ok(types.includes(type), `${path}: missing ${type} schema`);
  assert.ok(html.includes('data-warm-preview'), `${path}: standard design missing`);
  console.log(`PASS ${path}`);
}
(async () => {
  for (const path of pages) await check(path);
  await checkRedirect('/games/openra/editions/official?tab=install', '/games/openra?tab=install');
  await checkRedirect('/servers?game=openra', '/multiplayer?tab=servers&game=openra');
  const llms = await (await fetch(origin + '/llms.txt')).text();
  assert.match(llms, /weekly newsletter/i);
  assert.match(llms, /free games/i);
  assert.ok(!llms.includes('/new/'), 'AI citation links must remain canonical');
  const sitemap = await sitemapUrls(origin + '/sitemap.xml');
  assert.equal(new Set(sitemap).size, sitemap.length, 'Sitemap URLs must be unique');
  const paths = sitemap.map(url => new URL(url).pathname);
  assert.ok(!paths.some(path => path.startsWith('/new/')), 'Sitemap must not contain retired preview URLs');
  assert.ok(!paths.includes('/games/openra/editions/official'), 'Generated Official copies must not enter the sitemap');
  assert.ok(paths.includes('/games/openra/editions/combined-arms'), 'Real editions must retain their own pages');
  assert.ok(paths.includes('/mods/openra-combined-arms'), 'Mods must retain their own section');
  const eventUrls = paths.filter(path => path.startsWith('/events/'));
  assert.deepEqual(eventUrls, [], 'Event forms and short-lived events stay out of the sitemap');
  for (const path of ['/hosting/basic','/hosting/pro','/hosting/extreme','/controls','/editions','/guides/retroarch-netplay']) {
    assert.ok(paths.includes(path), 'Missing sitemap entry ' + path);
  }
  assert.ok(!paths.some(path => /^\/admin(?:\/|$)/.test(path)), 'Private event creation/admin must stay out of the sitemap');
  for (const path of paths.filter(path => path.startsWith('/gear/'))) {
    assert.equal(path, path.toLowerCase(), 'Gear paths must agree with their lowercase canonicals');
  }
  if (eventDetailPath) {
    const detail = await fetch(origin + eventDetailPath, { signal: AbortSignal.timeout(90000) });
    assert.equal(detail.status, 200, 'Linked event page must remain shareable');
    const detailTags = attributes(await detail.text());
    assert.match(detailTags.find(t => t.name === 'robots')?.content || '', /noindex/, 'Individual event must stay noindex');
    console.log('PASS individual event noindex');
  }
  console.log('PASS AI discovery and canonical sitemap');
})().catch(error => { console.error(error.message); process.exitCode = 1; });

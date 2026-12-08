// Read-only public-catalog guard comparison. No database or authenticated API access.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
async function main() {
  const args = process.argv.slice(2);
  const applied = args.includes('--applied');
  const names = args.filter(value => value !== '--applied');
  if (!names.length) throw new Error('Provide assembled wave filenames');
  const cache = new Map();
  const mismatches = [];
  let checked = 0;
  for (const name of names) {
    if (!/^cloud-completion-Release\d+\.json$/.test(name)) throw new Error('Invalid wave filename');
    const wave = JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
    for (const op of wave.operations) {
      const [slug, edition] = op.key.split('/');
      const endpoint = `/api/games/${encodeURIComponent(slug)}/${edition ? 'editions' : 'install'}`;
      if (!cache.has(endpoint)) {
        const response = await fetch(`https://playbound.club${endpoint}`, { signal: AbortSignal.timeout(30000), headers: { 'cache-control': 'no-cache' } });
        if (!response.ok) throw new Error(`${endpoint}: HTTP ${response.status}`);
        cache.set(endpoint, await response.json());
      }
      const data = cache.get(endpoint);
      const target = edition ? data.editions?.find(item => item.slug === edition) : { launcherInstall: data };
      if (!target) throw new Error(`Public target absent: ${op.key}`);
      for (const [field, expected] of Object.entries(applied ? op.set : op.expected)) {
        const actual = field.split('.').reduce((value, segment) => value?.[segment], target);
        if (!isDeepStrictEqual(actual ?? null, expected ?? null)) mismatches.push(`${op.key}: ${field}`);
      }
      checked++;
    }
  }
  console.log(`${checked} targets checked against current public catalog (${applied ? 'applied values' : 'expected guards'}); ${mismatches.length} mismatches`);
  for (const item of mismatches) console.error(item);
  if (mismatches.length) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

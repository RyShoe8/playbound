import { expect, it, vi } from 'vitest';
vi.mock('@/lib/gameHost/client', () => ({ resolveModdbOnHost: vi.fn() }));
import { resolveModdbOnHost } from '@/lib/gameHost/client';
import { probeGameInstall } from './catalogVersionProbe';
const page = 'https://www.moddb.com/games/example/downloads/windows';
it('discovers a new exact package but persists the permanent page, never the expiring CDN token', async () => {
  vi.mocked(resolveModdbOnHost).mockResolvedValue({url:'https://cdn.dbolical.com/new.zip?e=123',filename:'new.zip',id:'12',md5:'a'.repeat(32),sizeBytes:100,title:'Example 2'});
  const result = await probeGameInstall({kind:'direct-zip',url:page,versionLabel:'old'});
  expect(result.status).toBe('updated');
  expect(result.patch?.url).toBe(page);
  expect(result.patch?.fileName).toBe('new.zip');
  expect(JSON.stringify(result)).not.toContain('?e=');
  const pinned = await probeGameInstall({kind:'direct-zip',url:page,versionLabel:'old',autoUpdatePinned:false});
  expect(pinned.patch).toBeUndefined();
});
it('does not queue a release after an upstream failure', async () => {
  vi.mocked(resolveModdbOnHost).mockRejectedValue(new Error('upstream unavailable'));
  expect(await probeGameInstall({kind:'direct-zip',url:page,versionLabel:'old'})).toMatchObject({status:'stale',detectedVersion:'old'});
});

const overlay = { url: 'https://cdn.dbolical.com/mod.zip?temporary', filename: 'mod.zip', id: '42', md5: 'a'.repeat(32), sizeBytes: 1234, title: 'Mod' };
const recipe = { kind: 'locate-then-zip', overlayUrl: page, checksumMd5: overlay.md5, versionLabel: '3.0 beta, patch 01' };
const patch = { url: page + '-patch', checksumMd5: 'b'.repeat(32) };

it('checks archive and patch pins in order without storing a mirror URL or changing the edition version', async () => {
  const resolve = vi.mocked(resolveModdbOnHost).mockReset().mockResolvedValueOnce(overlay)
    .mockResolvedValueOnce({ ...overlay, md5: patch.checksumMd5.toUpperCase() });
  const result = await probeGameInstall({ ...recipe, extraOverlays: [patch] });
  expect(resolve.mock.calls).toEqual([[page], [patch.url]]);
  expect(result).toMatchObject({ status: 'ok', detectedVersion: recipe.versionLabel });
  expect(result.patch).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain('temporary');
});

it('flags a replaced patch even when the main archive is unchanged', async () => {
  vi.mocked(resolveModdbOnHost).mockReset().mockResolvedValue(overlay);
  const result = await probeGameInstall({ ...recipe, extraOverlays: [patch] });
  expect(result).toMatchObject({ status: 'stale', detectedVersion: recipe.versionLabel, note: expect.stringMatching(/Patch 1.*checksum/) });
  expect(result.patch).toBeUndefined();
});

it('keeps installer checks inconclusive if the host cannot resolve the file page', async () => {
  vi.mocked(resolveModdbOnHost).mockReset().mockRejectedValue(new Error('upstream unavailable'));
  const result = await probeGameInstall({ ...recipe, kind: 'locate-then-nsis' });
  expect(result).toMatchObject({ status: 'stale', detectedVersion: recipe.versionLabel });
  expect(result.patch).toBeUndefined();
});

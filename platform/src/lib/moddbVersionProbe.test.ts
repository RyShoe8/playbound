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
  expect(await probeGameInstall({kind:'direct-zip',url:page,versionLabel:'old'})).toMatchObject({status:'broken',detectedVersion:'old'});
});

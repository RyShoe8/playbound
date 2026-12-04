import assert from 'node:assert/strict';
import test from 'node:test';
import { autoplayEmbedUrl } from './heroMedia.js';

test('hero embeds request muted autoplay and expose their sound APIs', () => {
  const youtube = new URL(autoplayEmbedUrl({ kind: 'youtube', embedUrl: 'https://www.youtube.com/embed/abc123' }));
  assert.equal(youtube.searchParams.get('autoplay'), '1');
  assert.equal(youtube.searchParams.get('mute'), '1');
  assert.equal(youtube.searchParams.get('enablejsapi'), '1');
  assert.equal(youtube.searchParams.get('playlist'), 'abc123');

  const vimeo = new URL(autoplayEmbedUrl({ kind: 'vimeo', embedUrl: 'https://player.vimeo.com/video/98765' }));
  assert.equal(vimeo.searchParams.get('autoplay'), '1');
  assert.equal(vimeo.searchParams.get('muted'), '1');
  assert.equal(vimeo.searchParams.get('loop'), '1');
});

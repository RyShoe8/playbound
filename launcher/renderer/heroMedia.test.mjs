import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { heroMediaItems, playingEmbedUrl } from './heroMedia.js';

const here = import.meta.url;
const classify = url => url.includes('youtube')
  ? { kind: 'youtube', src: url, embedUrl: 'https://www.youtube.com/embed/abc123?rel=0' }
  : { kind: 'direct', src: url };

test('pressing Play starts an embedded trailer with its sound', () => {
  const youtube = new URL(playingEmbedUrl('https://www.youtube.com/embed/abc123?widget_referrer=x'));
  assert.equal(youtube.searchParams.get('autoplay'), '1');
  assert.equal(youtube.searchParams.get('widget_referrer'), 'x');
  assert.equal(youtube.searchParams.has('mute'), false);

  const vimeo = new URL(playingEmbedUrl('https://player.vimeo.com/video/98765'));
  assert.equal(vimeo.searchParams.get('autoplay'), '1');
  assert.equal(vimeo.searchParams.has('muted'), false);
});

test('trailers lead, and every item has a still to show', () => {
  const items = heroMediaItems({
    videos: ['https://x.test/a.mp4', 'https://www.youtube.com/watch?v=abc123', 'https://x.test/page'],
    screenshots: ['one.jpg', '', 'two.jpg'],
    coverImage: 'cover.jpg',
  }, classify, url => !url.endsWith('/page'));
  assert.deepEqual(items.map(item => item.label), ['Video 1', 'Video 2', 'Screenshot 1', 'Screenshot 2']);
  assert.deepEqual(items[0].stills, ['one.jpg', 'cover.jpg']);
  assert.deepEqual(items[1].stills, ['two.jpg', 'https://i.ytimg.com/vi/abc123/hqdefault.jpg', 'cover.jpg']);
});

test('the cover stands in only when a game has no media of its own', () => {
  const items = detail => heroMediaItems(detail, classify, () => true).map(item => item.src);
  assert.deepEqual(items({ coverImage: 'cover.jpg' }), ['cover.jpg']);
  assert.deepEqual(items({ coverImage: 'cover.jpg', screenshots: ['one.jpg'] }), ['one.jpg']);
  assert.deepEqual(items({}), []);
});

test('the website and launcher share one media panel stylesheet', () => {
  const read = path => readFileSync(new URL(path, here), 'utf8');
  assert.equal(read('gameMedia.css'), read('../../platform/src/app/game-media.css'));
  assert.match(read('index.html'), /<link rel="stylesheet" href="gameMedia.css" \/>/);
});

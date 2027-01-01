import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { heroMediaItems, autoplayEmbedUrl } from './heroMedia.js';

const here = import.meta.url;

test('showcase lettering stays on the artwork and preserves plain screenshots and card art', () => {
  const detail = {
    screenshots: ['first', 'second'],
    linkedArt: { wide: 'card', showcase: { image: 'second', wordmark: 'custom.svg' } },
  };
  const items = heroMediaItems(detail, classify, () => false);
  assert.deepEqual(items.map(item => [item.label, item.src, item.mark]), [
    ['Artwork', 'second', 'custom.svg'],
    ['Screenshot 1', 'first', undefined],
    ['Screenshot 2', 'second', undefined],
  ]);
  assert.equal(detail.linkedArt.wide, 'card');
});

test('a labelled base-game reference does not create an edition screenshot', () => {
  const showcase = { reference: true, image: 'parent', wordmark: 'custom.svg' };
  const items = heroMediaItems({ linkedArt: { showcase } }, classify, () => false);
  assert.deepEqual(items.map(item => item.label), ['Artwork']);
});
const classify = url => url.includes('youtube')
  ? { kind: 'youtube', src: url, embedUrl: 'https://www.youtube.com/embed/abc123?rel=0' }
  : { kind: 'direct', src: url };

test('embedded trailers start by themselves, muted and looping', () => {
  const youtube = new URL(autoplayEmbedUrl('https://www.youtube.com/embed/abc123?widget_referrer=x'));
  assert.equal(youtube.searchParams.get('autoplay'), '1');
  assert.equal(youtube.searchParams.get('widget_referrer'), 'x');
  assert.equal(youtube.searchParams.get('mute'), '1');
  assert.equal(youtube.searchParams.get('playlist'), 'abc123');

  const vimeo = new URL(autoplayEmbedUrl('https://player.vimeo.com/video/98765'));
  assert.equal(vimeo.searchParams.get('autoplay'), '1');
  assert.equal(vimeo.searchParams.get('muted'), '1');
  assert.equal(vimeo.searchParams.get('loop'), '1');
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

test("linked gallery artwork preserves the screenshot order and cover fallback", () => {
  const detail={linkedArt:{wide:"hero.jpg"},coverImage:"cover.jpg",screenshots:["shot.jpg"]};
  const items=heroMediaItems(detail,classify,()=>true);
  assert.deepEqual(items.map(x=>x.label),["Artwork","Screenshot 1"]);
  assert.deepEqual(items[0].stills,["hero.jpg","shot.jpg","cover.jpg"]);
  assert.deepEqual(items[1].stills,["shot.jpg","cover.jpg"]);
  const withVideo=heroMediaItems({...detail,videos:["https://x.test/a.mp4"]},classify,()=>true);
  assert.deepEqual(withVideo.map(x=>x.label),["Video 1","Screenshot 1"]);
  assert.deepEqual(withVideo[0].stills,["hero.jpg","shot.jpg","cover.jpg"]);
});

test("a linked logo keeps the first screenshot as a fallback without renumbering it",()=>{
  const items=heroMediaItems({linkedArt:{logo:"mark"},screenshots:["first"],coverImage:"cover"},()=>{},()=>true);
  assert.deepEqual(items[0].stills,["mark","first","cover"]);
  assert.equal(items[1].label,"Screenshot 1");
});

test("composed artwork follows trailers and leaves every original photo clean", () => {
  const linkedArt = { scene: "game", wide: "two.jpg", logo: "title.png" };
  const items = heroMediaItems({
    linkedArt, videos: ["https://x.test/a.mp4"], screenshots: ["one.jpg", "two.jpg"], coverImage: "cover.jpg",
  }, classify, () => true);
  assert.deepEqual(items.map(item => item.label), ["Video 1", "Artwork", "Screenshot 1", "Screenshot 2"]);
  assert.deepEqual(items.map(item => item.mark), [undefined, "title.png", undefined, undefined]);
  assert.deepEqual(items[1].stills, ["two.jpg", "one.jpg", "cover.jpg"]);
  assert.deepEqual(items[3].stills, ["two.jpg", "cover.jpg"]);
});

test("framed arcade artwork keeps the cover, video and unmasked gallery independent", () => {
  const linkedArt = { wide: "box.jpg", arcade: { screenshot: "play.jpg", logo: "logo.png" } };
  const items = heroMediaItems({
    linkedArt, videos: ["https://x.test/a.mp4"], screenshots: ["play.jpg"], coverImage: "cover.jpg",
  }, classify, () => true);
  assert.deepEqual(items.map(item => item.label), ["Video 1", "Artwork", "Screenshot 1"]);
  assert.equal(items[0].stills[0], "box.jpg");
  assert.deepEqual(items[1].stills, ["play.jpg", "box.jpg", "cover.jpg"]);
  assert.equal(items[1].mark, "logo.png");
  assert.deepEqual(items.map(item => item.arcade), [undefined, true, undefined]);
  assert.equal(items[2].src, "play.jpg");
  assert.equal(items[2].mark, undefined);
});

// Drives the real GameHeroMedia component in Chromium: node scripts/smoke-hero-media.cjs
const { buildSync } = require('esbuild');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [path.resolve(__dirname, '../../launcher')] }));
const assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const bundle = buildSync({stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import {GameHeroMedia} from './src/components/GameHeroMedia'; window.renderHero=(items)=>{window.reactRoot??=createRoot(document.getElementById('root'));window.reactRoot.render(<GameHeroMedia key={items[0].src} items={items} title="Test"/>)};`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"','process.env':'{}'}}).outputFiles[0].text;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('https://**', route => route.fulfill({ body: '<title>player</title>', contentType: 'text/html' }));
    await page.setContent('<div id="root" style="width:800px"></div>');
    await page.addStyleTag({ path: 'src/app/game-media.css' });
    await page.addScriptTag({ content: bundle });
    const button = name => page.getByRole('button', { name, exact: true });

    for (const [kind, host, link] of [['youtube', 'https://www.youtube-nocookie.com/embed/123', 'YouTube'], ['vimeo', 'https://player.vimeo.com/video/123', 'Vimeo']]) {
      await page.evaluate(items => window.renderHero(items), [{ type: 'embed', kind, src: `https://${kind}.com/123`, embedUrl: host, poster: null }, { type: 'image', src: pixel }]);
      const src = new URL(await page.locator('iframe').getAttribute('src'));
      assert.equal(src.searchParams.get('autoplay'), '1');
      assert.equal(src.searchParams.get(kind === 'youtube' ? 'mute' : 'muted'), '1');
      await page.locator('iframe[data-ready="true"]').waitFor();
      await page.getByRole('link', { name: new RegExp(link) }).waitFor();
      await button('Next media').click();
      assert.equal(await page.locator('iframe').count(), 0, 'leaving a trailer unloads it');
      assert.equal(await page.locator('.game-media-count').textContent(), 'Screenshot 1 / 1');
    }

    // A clip recorded here, so real decoding and sound are exercised offline.
    const clip = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180;
      const context = canvas.getContext('2d');
      const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
      const parts = []; recorder.ondataavailable = e => parts.push(e.data);
      const stopped = new Promise(done => { recorder.onstop = done; });
      recorder.start();
      const end = performance.now() + 2500;
      while (performance.now() < end) { context.fillStyle = `hsl(${performance.now() / 10} 80% 50%)`; context.fillRect(0, 0, 320, 180); await new Promise(requestAnimationFrame); }
      recorder.stop(); await stopped;
      return URL.createObjectURL(new Blob(parts, { type: 'video/webm' }));
    });
    await page.evaluate(src => window.renderHero([{ type: 'video', kind: 'direct', src }]), clip);
    await page.waitForFunction(() => { const v = document.querySelector('.game-media video'); return v && !v.paused && v.currentTime > 0.2; });
    assert.equal(await page.locator('video').evaluate(v => v.muted && v.loop), true, 'starts by itself, muted, and loops');
    await button('Turn video sound on').click();
    assert.equal(await page.locator('video').evaluate(v => v.muted), false);
    await button('Turn video sound off').waitFor();

    const voice = active => page.evaluate(value => {
      document.documentElement.toggleAttribute('data-party-voice', value);
      window.dispatchEvent(new Event('pb-voice-change'));
    }, active);
    await voice(true);
    await button('Play trailer').waitFor();
    assert.equal(await page.locator('video').count(), 0, 'joining voice releases active previews');
    await button('Play trailer').click();
    await page.waitForFunction(() => document.querySelector('video')?.muted);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await voice(false);
    await button('Play trailer').waitFor();
    assert.equal(await page.locator('video').count(), 0, 'reduced motion persists after a call');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => window.renderHero([{ type: 'video', kind: 'direct', src: 'https://example.com/broken.mp4' }]));
    await page.getByRole('alert').waitFor();
    await button('Try again').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: muted autoplay, provider embeds, sound, failure and cleanup.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

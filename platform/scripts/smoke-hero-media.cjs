const { buildSync } = require('esbuild');
const { chromium } = require(require.resolve('playwright', { paths: [require('node:path').resolve(__dirname, '../../launcher')] }));
const assert = require('node:assert/strict');
process.chdir(require('node:path').resolve(__dirname, '..'));
const bundle = buildSync({stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import {GameHeroMedia} from './src/components/GameHeroMedia'; window.renderHero=(items)=>{window.reactRoot??=createRoot(document.getElementById('root'));window.reactRoot.render(<GameHeroMedia items={items} title="Test"/>)};`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic'}).outputFiles[0].text;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://player.vimeo.com/**',r=>r.fulfill({body:'',contentType:'text/html'}));
 await page.setContent('<div id="root" style="position:relative;height:400px"></div>');
 await page.evaluate(()=>{
 window.calls=[];
 window.YT={Player:class{constructor(el,o){this.o=o;this.muted=true;el.replaceWith(document.createElement('iframe'));setTimeout(()=>o.events.onReady(),0)} mute(){this.muted=true} unMute(){this.muted=false} setVolume(){} isMuted(){return this.muted} playVideo(){window.calls.push('yt-play');this.o.events.onStateChange({data:1})} pauseVideo(){this.o.events.onStateChange({data:2})} destroy(){window.calls.push('yt-destroy')}}};
 window.Vimeo={Player:class{constructor(){this.events={}}on(e,f){this.events[e]=f}ready(){return Promise.resolve()}play(){window.calls.push('vimeo-play');this.events.play?.({});return Promise.resolve()}pause(){this.events.pause?.({});return Promise.resolve()}setVolume(){return Promise.resolve(1)}setMuted(m){this.events.volumechange?.({muted:m,volume:1});return Promise.resolve(m)}destroy(){window.calls.push('vimeo-destroy');return Promise.resolve()}}};
 Object.defineProperty(HTMLMediaElement.prototype,'play',{value(){this.dispatchEvent(new Event('play'));window.calls.push('direct-play');return Promise.resolve()}});
 Object.defineProperty(HTMLMediaElement.prototype,'pause',{value(){this.dispatchEvent(new Event('pause'))}});
 });
 await page.addScriptTag({content:bundle});
 for(const kind of ['youtube','vimeo']) {
 await page.evaluate(kind=>window.renderHero([{type:'embed',kind,src:`https://${kind}.com/123`,embedUrl:kind==='youtube'?'https://www.youtube-nocookie.com/embed/123':'https://player.vimeo.com/video/123',poster:null},{type:'image',src:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}]),kind);
 await page.getByRole('button',{name:'Pause video',exact:true}).waitFor();
 await page.getByRole('button',{name:'Turn video sound on',exact:true}).click();
 await page.getByRole('button',{name:'Turn video sound off',exact:true}).waitFor();
 await page.getByRole('button',{name:'Pause video',exact:true}).click();
 await page.getByRole('button',{name:'Play video',exact:true}).waitFor();
 await page.getByRole('button',{name:'Turn video sound off',exact:true}).click();
 await page.getByRole('button',{name:'Turn video sound on',exact:true}).waitFor();
 await page.getByRole('button',{name:'Next media',exact:true}).click();
 assert.equal(await page.locator('iframe').count(),0);
 await page.evaluate(()=>window.reactRoot.render(null));
 await page.waitForTimeout(50);
 }
 await page.evaluate(()=>window.renderHero([{type:'video',kind:'direct',src:'https://example.com/trailer.mp4'}]));
 await page.locator('video').waitFor();
 assert.equal(await page.locator('video').evaluate(v=>v.autoplay&&v.muted&&v.playsInline),true);
 await page.locator('video').evaluate(v=>v.dispatchEvent(new Event('canplay')));
 await page.getByRole('button',{name:'Pause video',exact:true}).waitFor();
 await page.getByRole('button',{name:'Turn video sound on',exact:true}).click();
 assert.equal(await page.locator('video').evaluate(v=>v.muted),false);
 const calls=await page.evaluate(()=>window.calls);
 for(const call of ['yt-play','yt-destroy','vimeo-play','vimeo-destroy','direct-play']) assert(calls.includes(call),call);
 assert.deepEqual(errors,[]);
 console.log('PASS: muted autoplay, sound toggles, pause/play, and slide cleanup for YouTube/Vimeo; native autoplay and sound toggle. Provider APIs mocked.');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});




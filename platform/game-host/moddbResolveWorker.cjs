// Network-only Electron helper: no BrowserWindow, page scripts, or game-host secrets.
const { app, net } = require('electron');
app.disableHardwareAcceleration();
app.setPath('userData', process.argv[3]);
const timer = setTimeout(() => app.exit(2), 60000);
app.whenReady().then(async () => {
  const page = new URL(process.argv[2]);
  if (page.protocol !== 'https:' || !/^(www\.)?moddb\.com$/i.test(page.hostname) ||
      !/^\/(mods|games|addons|engines)\/[^/]+\/downloads\/[^/]+\/?$/.test(page.pathname)) throw new Error('Invalid ModDB file page');
  const read = async (url) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await net.fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 PlayBound' }, signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`ModDB file page returned HTTP ${response.status}`);
        const html = await response.text();
        if (html.length > 4 * 1024 * 1024) throw new Error('ModDB page exceeded size limit');
        return html;
      } catch (error) { if (attempt === 1) throw error; }
    }
  };
  const html = await read(page.href);
  const cell = label => html.match(new RegExp(`<h5>\\s*${label}\\s*</h5>\\s*<span class="summary">([\\s\\S]*?)</span>`, 'i'))?.[1]?.replace(/<[^>]*>/g, '').trim() || '';
  const filename = cell('Filename');
  const md5 = cell('MD5 Hash').toLowerCase();
  const sizeBytes = Number(cell('Size').match(/\(([\d,]+) bytes\)/i)?.[1]?.replace(/,/g, ''));
  const id = html.match(/\/downloads\/start\/(\d+)/)?.[1];
  if (!filename || !id || !/^[a-f0-9]{32}$/.test(md5) || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) throw new Error('ModDB file metadata is incomplete');
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1]?.replace(/ file - ModDB.*$/i, '').trim() || filename;
  const start = `https://www.moddb.com/downloads/start/${id}`;
  const mirrors = await read(start);
  const mirror = mirrors.match(/href="(\/downloads\/mirror\/\d+\/\d+\/[A-Za-z0-9]+)"/i)?.[1];
  if (!mirror?.startsWith(`/downloads/mirror/${id}/`)) throw new Error('ModDB offered no matching mirror');
  const url = await new Promise((resolve, reject) => {
    const req = net.request({ url: new URL(mirror, start).href, redirect: 'manual' });
    req.setHeader('user-agent', 'Mozilla/5.0 PlayBound');
    req.setHeader('referer', start);
    const timeout = setTimeout(() => { req.abort(); reject(new Error('ModDB mirror timed out')); }, 15000);
    req.on('redirect', (_status, _method, location) => { clearTimeout(timeout); resolve(location); req.abort(); });
    req.on('response', response => { clearTimeout(timeout); reject(new Error(`ModDB mirror returned HTTP ${response.statusCode}`)); req.abort(); });
    req.on('error', error => { clearTimeout(timeout); reject(error); });
    req.end();
  });
  const target = new URL(url);
  if (target.protocol !== 'https:' || !/(^|\.)(dbolical|moddb)\.com$/i.test(target.hostname) ||
      decodeURIComponent(target.pathname.split('/').pop()) !== filename) throw new Error('ModDB returned a different package or host');
  console.log('PLAYBOUND_MODDB_RESULT=' + JSON.stringify({ url: target.href, filename, md5, sizeBytes, id, title }));
  clearTimeout(timer);
  app.exit(0);
}).catch(error => { console.error(error.message); clearTimeout(timer); app.exit(1); });

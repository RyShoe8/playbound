// Run with node scripts/setup-horizon.js when the wordmark changes. The same
// 2x banner ships inside Windows setup and on the optional components screen.
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("../../platform/node_modules/sharp");
const assets = path.join(__dirname, "../assets");
const width = 780, height = 176;
const mark = fs.readFileSync(path.join(assets, "logo-on-dark.svg"), "utf8");
let seed = 73;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const stars = Array.from({ length: 112 }, () => {
  const x = Math.round(rand() * width), y = Math.round(rand() * 83);
  return '<path fill="#eefaff" opacity="' + (0.2 + rand() * 0.8) + '" d="M' + x + ' ' + y +
    (rand() > 0.93 ? 'v-2h1v2h2v1h-2v2h-1v-2h-2v-1z' : 'h1v1h-1z') + '"/>';
});
function ridge(points, color) {
  let d = "";
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [x2, y2] = points[i];
    for (let a = x; a < x2; a += 2) {
      d += (d ? 'H' + a + 'V' : 'M' + a + ' ') + 2 * Math.round((y + (y2-y)*(a-x)/(x2-x)) / 2 + rand()*1.6);
    }
  }
  return '<path fill="' + color + '" d="' + d + 'H780V176H0Z"/>';
}
function forest(x, end, y, slope, max, fill) {
  let d = '';
  for (; x < end; x += 4) {
    const h = Math.floor((0.1 + rand() ** 3) * max / 2);
    const ground = Math.floor(y + slope*x);
    d += 'M' + x + ' ' + ground + 'v-' + (2*h) + 'h2v' + (2*h) + 'z';
    for (let j = 2; j < h; j++) {
      const w = Math.round(j * 0.21 * (j % 4 === 0 ? 0.65 : 1)) * 2;
      d += 'M' + (x-w) + ' ' + (ground - 2*(h-j)) + 'h' + (2*w+2) + 'v2h-' + (2*w+2) + 'z';
    }
  }
  return '<path fill-rule="nonzero" fill="' + fill + '" d="' + d + '"/>';
}
const ripples = Array.from({length: 84}, () => {
  const y = rand()*48, x = Math.round(571 + (rand() - 0.5)*(115+y*2));
  return '<path opacity="' + rand()*0.7 + '" fill="' + (Math.abs(x-567)<32 ? '#fff8c1':'#75d9f5') +
    '" d="M' + x + ' ' + Math.round(129+y) + 'h' + Math.round(3+rand()*23) + 'v1h-23z"/>';
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1560" height="352" viewBox="0 0 780 176">
<defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#072640"/><stop offset=".32" stop-color="#0b6fa8"/><stop offset=".58" stop-color="#50c7e9"/><stop offset=".74" stop-color="#ffe8b4"/></linearGradient>
 <radialGradient id="glow"><stop stop-color="#ffdc8b"/><stop offset=".45" stop-color="#ffe0a0" stop-opacity=".74"/><stop offset="1" stop-color="#73ddf4" stop-opacity="0"/></radialGradient>
 <linearGradient id="water" x2="0" y2="1"><stop stop-color="#caf8ff"/><stop offset=".26" stop-color="#299bc9"/><stop offset="1" stop-color="#095582"/></linearGradient>
 <linearGradient id="shade"><stop stop-color="#080f18"/><stop offset=".26" stop-color="#091524" stop-opacity=".98"/><stop offset=".49" stop-color="#0a2336" stop-opacity=".75"/><stop offset=".68" stop-color="#0d3655" stop-opacity="0"/></linearGradient>
 <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fffbd2"/><stop offset="1" stop-color="#ffb077"/></linearGradient>
</defs>
<rect width="780" height="176" fill="url(#sky)"/>${stars.join('')}
<circle cx="578" cy="93" r="122" fill="url(#glow)"/><circle cx="578" cy="93" r="43" fill="url(#sun)"/>
<path fill="#ffc466" d="M530 88h92v1h-92zM530 94h92v2h-92zM530 101h92v3h-92zM530 110h92v4h-92z"/>
<path fill="#caf7ff" opacity=".66" d="M472 72h26v-3h23v2h11v2h-60zM618 58h29v-3h11v2h12v2h-52zM439 80h35v2h-35z"/>
${ridge([[0,92],[410,49],[466,90],[495,74],[544,109],[560,102],[594,113],[653,73],[686,93],[780,47]],'#419ebb')}
${ridge([[0,78],[345,39],[437,91],[461,83],[512,111],[533,107],[566,122],[586,119],[625,107],[690,66],[712,81],[780,53]],'#246391')}
${ridge([[0,105],[380,52],[434,88],[466,97],[516,122],[542,126],[600,128],[676,102],[714,77],[780,71]],'#13496a')}
<path fill="url(#water)" d="M0 127H780V176H0Z"/>${ripples.join('')}
${forest(280,493,7,.257,31,'#0c354e')}${forest(654,780,294,-.268,34,'#0c354e')}
<path fill="#0c354e" d="M0 49L493 129L527 134H0ZM625 132L654 117L780 77V132Z"/>
${forest(278,482,-12,.37,61,'#071a2b')}${forest(652,780,444,-.435,69,'#071a2b')}
<path fill="#071a2b" d="M0 8L397 121L478 151H505V155H532V157H553V167H566V176H0ZM606 176V166H637V158H650V154L780 96V176Z"/>
<rect width="780" height="176" fill="url(#shade)"/>
${mark.slice(mark.indexOf("<svg")).replace('width="1500" height="340"', 'x="40" y="43" width="280" height="63.5"')}
</svg>`;
sharp(Buffer.from(svg)).png({compressionLevel:9}).toFile(path.join(assets, "setup-horizon.png"));

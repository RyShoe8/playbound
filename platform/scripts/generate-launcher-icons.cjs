const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const {navy, blue} = require('../branding/arcade-master.json').colors;

// NSIS expects an uncompressed, bottom-up 24-bit Windows bitmap (BGR, padded rows).
async function wizardBitmap(name, width, height, image, left, top) {
  const pixels = await sharp({create: {width, height, channels: 3, background: navy}})
    .composite([
      {input: image, left, top},
      {input: {create: {width, height: 3, channels: 3, background: blue}}, left: 0, top: height - 3},
    ]).removeAlpha().raw().toBuffer();
  const stride = (width * 3 + 3) & ~3;
  const bmp = Buffer.alloc(54 + stride * height);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeUInt32LE(width, 18);
  bmp.writeUInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(stride * height, 34);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 3;
      const dest = 54 + (height - 1 - y) * stride + x * 3;
      bmp[dest] = pixels[src + 2];
      bmp[dest + 1] = pixels[src + 1];
      bmp[dest + 2] = pixels[src];
    }
  }
  fs.writeFileSync(path.resolve(__dirname, '../../launcher/nsis', name), bmp);
}

async function main() {
  const assets = path.resolve(__dirname, '../../launcher/assets');
  const source = fs.readFileSync(path.join(assets, 'icon.svg'));
  const smallSource = fs.readFileSync(path.join(assets, 'icon-small.svg'));
  const png = size => sharp(size <= 64 ? smallSource : source).resize(size, size).png().toBuffer();
  fs.writeFileSync(path.join(assets, 'icon.png'), await png(1024));
  fs.writeFileSync(path.join(assets, 'tray-icon.png'), await png(64));
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = await Promise.all(sizes.map(png));
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + index * 16;
    header[entry] = header[entry + 1] = sizes[index] === 256 ? 0 : sizes[index];
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  fs.writeFileSync(path.join(assets, 'icon.ico'), Buffer.concat([header, ...images]));
  fs.writeFileSync(path.resolve(__dirname, '../src/app/favicon.ico'), Buffer.concat([header, ...images]));
  const logo = path.resolve(__dirname, '../public/brand/playbound-arcade-on-dark.svg');
  await wizardBitmap('header.bmp', 150, 57, await sharp(logo).resize(140).png().toBuffer(), 5, 5);
  await wizardBitmap('sidebar.bmp', 164, 314, await png(128), 18, 80);
  console.log('Generated arcade launcher, tray, browser, and Windows installer artwork.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

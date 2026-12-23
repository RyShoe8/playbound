/**
 * Trailer moments for guide pages. They stream from Steam and loop a short
 * stretch of real play, so a visitor never sits through a studio logo.
 */
export type GuideClip = { src: string; start?: number; seconds?: number };

const steam = (path: string, start: number, seconds = 14): GuideClip => ({
  src: `https://video.akamai.steamstatic.com/store_trailers/${path}`,
  start,
  seconds,
});

const POE2 = "2694490/448308184/f5a86807fbafca52108f142b8ee7b9e0ec40d2b9/1797027314/hls_264_master.m3u8?t=1797030960";

export const TRAILERS = {
  mindustry: steam("1127400/513005/22b13cc59ae5b80da4b408e84ca9893f93af2cc0/1750624352/hls_264_master.m3u8?t=1668166004", 20),
  factorio: steam("427520/304267/85d20dca016cf0be38ac38dbfd4d0b19d4455faf/1750529741/hls_264_master.m3u8?t=1597395492", 26),
  stardew: steam("413150/336433/0058de516bf7c46986ba1e81172ffd3c2ca6cad7/1750527541/hls_264_master.m3u8?t=1754692862", 36),
  basketball: steam("661940/176059/2115700902db8f0c3f08ef91703b6f21d42f7133/1751127370/hls_264_master.m3u8?t=1533114054", 20),
  poe2: steam(POE2, 82),
  poe2Boss: steam(POE2, 199, 12),
  poe: steam("238960/2118335004/5735e361fe1edee7420dec7826a7f092e405720c/1793993715/hls_264_master.m3u8?t=1794003949", 72.4, 13),
  warframe: steam("230410/1805733905/334f64957d47e451df8854e0840da5ca03329ecc/1781634802/hls_264_master.m3u8?t=1781709564", 40),
  grimDawn: steam("219990/14650/f5b9475fdaa994ffbb3930c466052a761ccd3be2/1750481500/hls_264_master.m3u8?t=1457088973", 20),
  lastEpoch: steam("899770/29619754/9f8c74647f944e78a3d7c6d073f3ed20e4322935/1789736335/hls_264_master.m3u8?t=1789748823", 44),
  torchlight2: steam("200710/1780865072/aa9925db1fab58feaef040e97d9807f8518dbfc0/1779262296/hls_264_master.m3u8?t=1779262561", 61),
  cdogs: { src: "/guides/c-dogs.mp4" },
} satisfies Record<string, GuideClip>;

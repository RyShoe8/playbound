// Offline, trusted exhibition footage only. No API, job queue or access to user replays.
// node coop-preview.mjs coop-erekir /path/to/game-only.mp4 /path/to/staging 2 17 896:504:192:110
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { coopStories } from "../../public/library-owned/coopStories.mjs";

const [key, source, staging, start = "0", seconds = "15", crop] = process.argv.slice(2);
const story = coopStories.find(row => row.key === key);
if (!story || !source || !staging || !/^\d+(\.\d+)?$/.test(start) ||
    !/^\d+$/.test(seconds) || Number(seconds) < 8 || Number(seconds) > 45 ||
    (crop && !/^\d+:\d+:\d+:\d+$/.test(crop))) {
  throw Error("Expected campaign key, recording, output folder, [start seconds] [8–45 seconds] [w:h:x:y]");
}
const colors = { "battle-for-wesnoth": "fadd9d", freedoom: "ff9965", mindustry: "73ffdb" };
const tone = "0x" + colors[story.slug];
const enable = ":enable='lt(t,3.25)'";
const filters = [
  crop ? "crop="+crop : "crop=trunc(min(iw\\,ih*16/9)/2)*2:trunc(min(ih\\,iw*9/16)/2)*2",
  "scale=960:540:flags=lanczos", "setsar=1",
  "drawbox=x=0:y=410:w=960:h=130:c=0x070d15@0.85:t=fill"+enable,
  "drawbox=x=26:y=435:w=4:h=78:c="+tone+":t=fill"+enable,
  "drawtext=fontfile=brand.ttf:text='PLAYBOUND   /   CAMPAIGNS':fontsize=16:fontcolor="+tone+":x=48:y=438"+enable,
  "drawtext=fontfile=brand.ttf:textfile=title.txt:expansion=none:fontsize=35:fontcolor=white:x=46:y=469"+enable,
  "fade=in:d=0.25", "fade=out:st="+(Number(seconds)-1)+":d=1",
];
const work = mkdtempSync(join(tmpdir(), "playbound-coop-"));
function encode(...args) {
  execFileSync("ffmpeg", ["-loglevel","error","-nostdin","-xerror",...args], {cwd:work});
}
try {
  writeFileSync(join(work, "title.txt"), story.title);
  copyFileSync(fileURLToPath(new URL("../../public/brand/warm-fonts/dm-sans-bold.ttf", import.meta.url)), join(work, "brand.ttf"));
  encode("-ss",start,"-i",resolve(source),"-map","0:v:0","-an","-t",seconds,"-vf",filters.join(","),
    "-c:v","libx264","-pix_fmt","yuv420p","-crf","23","-preset","veryfast","-movflags","+faststart","sample.mp4");
  const duration = Number(execFileSync("ffprobe", ["-v","error","-show_entries","format=duration",
    "-of","csv=p=0","sample.mp4"], {cwd:work, encoding:"utf8"}));
  if (!(Math.abs(duration-Number(seconds))<0.3)) throw Error("Recording is too short");
  encode("-i","sample.mp4","-f","null","-");
  encode("-ss","6","-i","sample.mp4","-frames:v","1","-q:v","3","sample.jpg");
  mkdirSync(staging,{recursive:true});
  for (const ext of [".mp4",".jpg"]) copyFileSync(join(work,"sample"+ext),join(staging,key+ext));
} finally {
  rmSync(work,{recursive:true,force:true});
}

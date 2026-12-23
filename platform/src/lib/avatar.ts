import sharp from "sharp";

const formats = new Map([["image/jpeg","jpeg"],["image/png","png"],["image/webp","webp"]]);

export async function processAvatar(bytes:Buffer, mime:string, position = 50) {
  const format=formats.get(mime);
  const signature=bytes.subarray(0,12);
  if (!format || !(signature.subarray(0,3).equals(Buffer.from([255,216,255])) ||
    signature.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
    (signature.toString("ascii",0,4)==="RIFF" && signature.toString("ascii",8,12)==="WEBP"))) return null;
  try {
    const image=sharp(bytes,{limitInputPixels:16_000_000,failOn:"warning"});
    const meta=await image.metadata();
    if(meta.format!==format || (meta.pages??1)>1 || Math.min(meta.width,meta.height)<64) return null;
    // Only the normalized crop is sent for screening and served to players.
    const { width, height } = meta.autoOrient;
    const side = Math.min(width, height);
    return await image.autoOrient().extract({
      left: Math.round((width - side) * position / 100),
      top: Math.round((height - side) * position / 100),
      width: side, height: side,
    }).resize(320,320).flatten({background:"#152333"})
      .webp({quality:85}).toBuffer();
  } catch { return null; }
}

export function picture(bytes:Buffer) {
  return new Response(new Uint8Array(bytes),{headers:{
    "Content-Type":"image/webp","X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store",
    "Content-Security-Policy":"default-src 'none'; sandbox",
  }});
}

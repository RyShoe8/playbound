import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import lines from "./ubuntuSetup.json";
export const installer = lines.join("\n");
export const sha256 = createHash("sha256").update(installer).digest("hex");
const ttl = 15 * 60 * 1000;
function signature(expires: number) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw Error("Download signing unavailable");
  return createHmac("sha256", secret)
    .update("playbound-forge-ubuntu-v1/" + sha256 + "/" + expires)
    .digest("hex");
}
export function setupDownload(now = Date.now()) {
  const expires = now + ttl;
  return {
    sha256,
    expires,
    url:
      "/api/hosting/self-hosted/ubuntu?expires=" +
      expires +
      "&signature=" +
      signature(expires),
  };
}
export function acceptsDownload(query: URLSearchParams, now = Date.now()) {
  const expires = Number(query.get("expires")),
    signed = query.get("signature") || "";
  if (
    !process.env.NEXTAUTH_SECRET ||
    !Number.isSafeInteger(expires) ||
    expires <= now ||
    expires > now + ttl ||
    !/^[0-9a-f]{64}$/.test(signed)
  )
    return false;
  return timingSafeEqual(
    Buffer.from(signed, "hex"),
    Buffer.from(signature(expires), "hex"),
  );
}

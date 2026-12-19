import { createCipheriv, publicEncrypt, randomBytes } from "node:crypto";

// Only the room supervisor holds the private key. Bind both ciphertexts to the
// immutable room ID and game, including when the agent connection is HTTP.
const publicKey = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAypMTq/xr4CgY8sk5Btm0
3NDzWvage6LRgy2B/Ey7qVxa1e3PQht+n9mWky5UU90Uh+ZGnausTQ/IL62dzmS6
TXVDdiWb65ojRPNDINUWNG48XAWaZXH2zkn9r5TWcayuE9H4DxH/wVc/CvE3BlZ8
JThKmCkrOUDXEa1FrwkvDu5R3YjOhSt76yvzkopOq7YxUGal0EjbD3YcEY8fpk4k
XldRFLGREVkgDoSrtddp2Ddw+8fBOMQLjIzAXnsIl5dPYgbEYo4wPValrvpJN9cp
f1uTfkcDtqnNcLskxCaAA//6xFkW7/zIVDsJRBNdV/rTOnORXxCRz4H2uTeEyUFi
LSYjpLYpr5grpaF2MPoc2jCU+alvK+kkQ0qP37+VMsUyteI/DSnGiEzWBsouPZ3V
spDKOhULqIh6MwcP63UyeFUgJyEPo1EFLIyhuzA0AtixXNO5B+kxk5a8NHCoDgvK
Wz2WYTe6Ljbo74CEQQilvagvT7/atl8NYq/IfNGpJFAZAgMBAAE=
-----END PUBLIC KEY-----`;
export function requiresRentalToken(slug: string) {
  return ["valheim", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"].includes(slug) || slug === "dont-starve-together" || slug === "unfortunate-spacemen" || slug === "unturned" || slug === "aneurism-iv";
}

export function sealToken(slug: string, id: string, input: unknown) {
  const token = typeof input === "string" ? input.trim() : "";
  if (!requiresRentalToken(slug) || !/^[a-f0-9]{24}$/.test(id)) return null;
  if (["valheim", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"].includes(slug) && (input !== token || !/^[A-Za-z0-9_-]{8,32}$/.test(token))) return null;
  if (slug === "unfortunate-spacemen" && !/^[a-f0-9]{32}$/i.test(token)) return null;
  if (slug === "unturned" ? !/^[a-f0-9]{20,64}$/i.test(token) : !/^[!-~]{1,4096}$/.test(token)) return null;
  if (slug === "aneurism-iv" && !/^76561[0-9]{12}:[a-fA-F0-9]{32}$/.test(token)) return null;
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const aad = Buffer.from(slug + ":" + id);
  const sealed = publicEncrypt({ key: publicKey, oaepHash: "sha256", oaepLabel: aad }, key);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  return Buffer.concat([sealed, iv, cipher.update(token), cipher.final(), cipher.getAuthTag()]).toString("base64");
}

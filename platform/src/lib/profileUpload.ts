export { readLimited } from "./readLimited";

export function sameSiteChange(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  return site ? site === "same-origin" : !origin || origin === new URL(req.url).origin;
}

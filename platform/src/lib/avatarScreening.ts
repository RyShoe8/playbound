import { createHash, createHmac } from "node:crypto";

const path = "/api/webhooks/playbound-avatar";

export async function screenAvatar(bytes: Buffer): Promise<"SAFE" | "BLOCK" | null> {
  const secret = process.env.NUCLEAS_ROUNDUP_SECRET?.trim();
  if (!secret) return null;
  const body = bytes.toString("base64");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.POST.${path}.${body}`).digest("hex");
  try {
    const response = await fetch("https://nucleas.app" + path, {
      method: "POST", body, redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(40_000),
      headers: {
        "content-type": "text/plain",
        "x-nucleas-timestamp": timestamp,
        "x-nucleas-signature": signature,
      },
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (result?.sha256 !== createHash("sha256").update(bytes).digest("hex")) return null;
    return result.verdict === "SAFE" || result.verdict === "BLOCK" ? result.verdict : null;
  } catch {
    return null;
  }
}

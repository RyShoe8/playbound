import { createHmac } from "node:crypto";
import { after } from "next/server";

export function notifyGamePublished() {
  const secret = process.env.NUCLEAS_ROUNDUP_SECRET?.trim();
  if (!secret) return;
  after(async () => {
    const path = "/api/webhooks/playbound-published";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secret).update(`${timestamp}.POST.${path}.`).digest("hex");
    try {
      const response = await fetch("https://nucleas.app" + path, { method: "POST", redirect: "error", signal: AbortSignal.timeout(5000), headers: { "x-nucleas-timestamp": timestamp, "x-nucleas-signature": signature } });
      if (!response.ok) console.warn("[game-published] Nucleas wake returned", response.status);
    } catch {
      console.warn("[game-published] Nucleas wake unavailable; the catalog is available for reconciliation.");
    }
  });
}

import { afterEach, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { GET, POST } from "./route";
import { resetEbayTokenForTests } from "@/lib/commerce/ebayBrowse";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); resetEbayTokenForTests(); });
const endpoint = "https://playbound.club/api/ebay/account-deletion";

it("uses the registered URL even behind a proxy and decodes challenge values once", async () => {
  const token = "Test-_12".repeat(8);
  vi.stubEnv("EBAY_DELETION_VERIFICATION_TOKEN", token);
  const result = GET(new Request("https://internal.test/?challenge_code=a%2Bb"));
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual({
    challengeResponse: createHash("sha256").update("a+b" + token + endpoint).digest("hex"),
  });
});

it("rejects an absent challenge and an invalid configuration", () => {
  vi.stubEnv("EBAY_DELETION_VERIFICATION_TOKEN", "");
  expect(GET(new Request(endpoint)).status).toBe(400);
  expect(GET(new Request(endpoint + "?challenge_code=test")).status).toBe(503);
});

const payload = JSON.stringify({ metadata: { topic: "MARKETPLACE_ACCOUNT_DELETION" },
  notification: { notificationId: "event", data: { userId: "fixture" } } });
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const message = (kid: string, body = payload) => new Request(endpoint, {
  method: "POST", body, headers: { "x-ebay-signature": Buffer.from(JSON.stringify({
    kid, signature: sign("sha1", Buffer.from(payload), privateKey).toString("base64"),
  })).toString("base64") },
});

it("validates signed payloads, accepts replays and rejects tampering", async () => {
  vi.stubEnv("EBAY_CLIENT_ID", "test");
  vi.stubEnv("EBAY_CLIENT_SECRET", "test");
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: "test" }))
    .mockResolvedValueOnce(Response.json({ key: publicKey.export({ type: "spki", format: "pem" }), digest: "SHA1" }));
  vi.stubGlobal("fetch", fetcher);
  expect((await POST(message("sample-key"))).status).toBe(204);
  expect((await POST(message("sample-key"))).status).toBe(204);
  expect((await POST(message("sample-key", payload.replace("fixture", "tampered")))).status).toBe(412);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("does not acknowledge unsigned or unverified events as processed", async () => {
  vi.stubEnv("EBAY_CLIENT_ID", "test");
  vi.stubEnv("EBAY_CLIENT_SECRET", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {status:401})));
  expect((await POST(new Request(endpoint, {method:"POST",body:payload}))).status).toBe(412);
  expect((await POST(message("another-key"))).status).toBe(503);
});

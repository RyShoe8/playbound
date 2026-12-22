import { constants, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hostGames } from "./hostGames.js";
import { lockKey } from "./machinePanel.js";

type OwnerKey = { name: string; url: string; link: string; steps: string[]; fields: { label: string; pattern: string; max: number }[] };
const keyed = Object.entries(hostGames as unknown as Record<string, { steam?: { key?: OwnerKey } }>)
  .flatMap(([game, spec]) => (spec.steam?.key ? [[game, spec.steam.key] as const] : []));

describe("owner keys", () => {
  it("locks a key so only the machine can open it", async () => {
    const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const publicKey = pair.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    const locked = await lockKey(publicKey, "0123456789ABCDEF".repeat(2));
    expect(locked).toMatch(/^[A-Za-z0-9+/]{342}==$/);
    expect(privateDecrypt({ key: pair.privateKey, oaepHash: "sha256", padding: constants.RSA_PKCS1_OAEP_PADDING },
      Buffer.from(locked, "base64")).toString()).toBe("0123456789ABCDEF".repeat(2));
  });

  it("gives every game that needs a key its own instructions", () => {
    expect(keyed.map(([game]) => game).sort()).toEqual(
      ["aneurism-iv", "counter-strike-2", "dont-starve-together", "unfortunate-spacemen", "unturned"]);
    for (const [, key] of keyed) {
      expect(key.url).toMatch(/^https:\/\/(steamcommunity\.com|accounts\.klei\.com)\//);
      expect(key.steps.length).toBeGreaterThan(2);
      expect(key.fields.length).toBeGreaterThan(0);
      for (const field of key.fields) expect(() => new RegExp(field.pattern)).not.toThrow();
    }
  });
});

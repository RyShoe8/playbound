import { describe, expect, it } from "vitest";
import { playTogetherItems } from "./playTogether";
import type { RegistryLookups } from "./status";

const reg = (over: Partial<RegistryLookups> = {}): RegistryLookups => ({
  adapter: () => ({ registered: true, adapterType: "virtual-lan" }),
  inPartyList: () => true,
  canUseCouch: () => false,
  dedicatedServer: () => null,
  pendingDedicated: () => null,
  savedWorlds: () => false,
  hasPlayerCounter: () => false,
  ...over,
});

describe("playTogetherItems", () => {
  it("lists only what is wired", () => {
    expect(playTogetherItems("g", reg(), { maxPlayers: 8 }).map((i) => i.key)).toEqual(["lan", "party"]);
  });
  it("offers no Party for official-server games and nothing for unregistered ones", () => {
    expect(playTogetherItems("g", reg({ adapter: () => ({ registered: true, adapterType: "official" }) })).map((i) => i.key)).toEqual(["official"]);
    expect(playTogetherItems("g", reg({ adapter: () => ({ registered: false, adapterType: "official" }) }))).toEqual([]);
  });
  it("hides a server that is still pending", () => {
    const server = { dedicatedServer: () => ({ title: "G", port: 1, protocol: "udp" }) };
    expect(playTogetherItems("g", reg(server)).some((i) => i.key === "server")).toBe(true);
    expect(playTogetherItems("g", reg({ ...server, pendingDedicated: () => "recipe" })).some((i) => i.key === "server")).toBe(false);
  });
});

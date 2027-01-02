import { expect, it } from "vitest";
import { getOfficialPartySteps } from "./adapters";
import { defaultHostMode, hostModesFor, publicLobbyPortFor } from "./hostModes";
import { lanPayloadFromDoc } from "@/lib/virtualLan/provision";
import { isPartyAdapterSlug } from "./partyAdapterSlugs";
import { getPartyHostableGame } from "@/lib/gameHost/catalog";

it.each([
  ["staxel", "38465"],
  ["quake-iii-arena", "27960"],
  ["swat-4-gold-edition", "10480"],
  ["star-wars-jedi-knight-jedi-academy", "29070"],
])("offers private %s play without replacing native lobbies", (slug, port) => {
  expect(isPartyAdapterSlug(slug)).toBe(true);
  expect(defaultHostMode(slug)).toBeNull();
  expect(getOfficialPartySteps(slug, null).length).toBeGreaterThan(0);
  expect(hostModesFor(slug)).toContain("self");
  expect(lanPayloadFromDoc(slug, "self").steps.join(" ")).toContain(port);
  expect(getPartyHostableGame(slug)).toBeNull();
});

it("does not offer the new LAN guides to unreviewed editions", () => {
  for (const slug of ["staxel", "quake-iii-arena"]) {
    expect(hostModesFor(slug, "unverified")).not.toContain("self");
    expect(lanPayloadFromDoc(slug, "self", null, "unverified").steps).toEqual([]);
  }
  expect(lanPayloadFromDoc("quake-iii-arena", "self", null, "cpma").steps[0]).toContain("CPMA");
});

it("uses TCP for Starbound game connections, never its optional query", () => {
  expect(publicLobbyPortFor("starbound")).toEqual({ protocol: "tcp", port: 21025 });
  expect(lanPayloadFromDoc("starbound", "self").hostPort).toBe(21025);
  expect(getPartyHostableGame("starbound")).toBeNull();
});

it.each([
  ["return-to-castle-wolfenstein", "27960"],
  ["stardew-valley", "Join LAN Game"],
  ["freelancer", "FLServer.exe /p2302"],
])("uses the correct client for %s", (slug, fragment) => {
  expect(lanPayloadFromDoc(slug, "self").steps.join(" ")).toContain(fragment);
  expect(hostModesFor(slug)).not.toContain("dedicated");
});

it("keeps the DayZ launcher and the Dark Forces co-op runtime separate from managed hosting", () => {
  expect(getOfficialPartySteps("dayz", null).join(" ")).toContain("required mods");
  const game = "star-wars-dark-forces-remaster";
  expect(hostModesFor(game)).toEqual([]);
  expect(hostModesFor(game, "co-op-edition")).toEqual(["self"]);
  expect(lanPayloadFromDoc(game, "self", null, "co-op-edition").steps.join(" ")).toContain("two players");
});

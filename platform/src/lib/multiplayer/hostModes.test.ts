import { describe, it, expect } from "vitest";
import { catalogIntegrationEntries, setCatalogIntegrations } from "@/lib/integrations/overlay";

it.each([
  ["quake-iii-arena", "cpma", "CPMA"], ["quake-iii-arena", "defrag", "DeFRaG"],
  ["quake-iii-arena", "excessive-plus", "Excessive Plus"], ["quake-iii-arena", "osp2-be", "OSP2-BE"],
  ["quake-iii-arena", "true-combat", "True Combat"], ["mount-and-blade-warband", "the-deluge", "The Deluge"],
])("keeps the %s %s module reminder with the selected transport", (slug, edition, title) => {
  const saved = catalogIntegrationEntries();
  try {
    const adapterType = slug === "quake-iii-arena" ? "direct-ip" : "official";
    setCatalogIntegrations([[slug, {multiplayer: {
      adapterType, virtualLan:{inGameSteps:["Host a game", "Join the host"]},
      ...(adapterType === "direct-ip" && {selfHost:{port:27960,protocol:"udp",verified:true}}),
    }}]]);
    expect(getOfficialPartySteps(slug, null, edition)[0]).toContain(title);
    expect(getOfficialPartySteps(slug, "self", edition)).toEqual([]);
    const lan = lanPayloadFromDoc(slug, "self", null, edition);
    expect(lan.enabled).toBe(true);
    expect(lan.steps).toEqual([expect.stringContaining(title), "Host a game", "Join the host"]);
    expect(lanPayloadFromDoc(slug, "self").steps).toEqual(["Host a game", "Join the host"]);
    expect(getOfficialPartySteps(slug, null, "another-mod").join(" ")).not.toContain(title);
  } finally {
    setCatalogIntegrations(saved);
  }
});

it.each([
  ["freespace-upgrade", "FreeSpace Upgrade", "separate FreeSpace 2 Co-op Campaign"],
  ["co-op-campaign", "FreeSpace 2 Co-op Campaign", "FreeSpace 2 COOP UP - Part 01"],
  ["great-war-co-op", "The Great War Co-op", "FREESPACE COOP UP PART 1"],
  ["silent-threat-reborn-co-op", "Silent Threat: Reborn Co-op", "Silent Threat: Reborn Part 1"],
])("explains when pilots can join %s without sending single-player editions to the lobby", (edition, title, start) => {
  const steps = getOfficialPartySteps("freespace-2", null, edition);
  expect(steps[0]).toContain(title);
  expect(steps[1]).toContain(start);
  expect(steps.join(" ")).toMatch(/multiplayer pilot.*Ready Room.*Forming/);
  expect(getOfficialPartySteps("freespace-2", null, "silent-threat-reborn")).toEqual([]);
  expect(getOfficialPartySteps("freespace-2", "dedicated", edition)).toEqual([]);
});

it("uses the Rebellion 2 browser even when the party previously used the base game's LAN", () => {
  const slug = "star-wars-empire-at-war-gold-pack";
  const edition = "rebellion-2";
  expect(hostModesFor(slug, edition)).toEqual([]);
  expect(defaultHostMode(slug, edition)).toBeNull();
  expect(lanPayloadFromDoc(slug, "self", null, edition).enabled).toBe(false);
  expect(getOfficialPartySteps(slug, null, edition).join(" ")).toMatch(/Host Game.*Refresh.*Join Game/);
  expect(getOfficialPartySteps(slug, null).join(" ")).not.toContain("Rebellion 2");
});

it("uses Unbound's lobby without provisioning the retail Zero Hour LAN", () => {
  const slug = "command-conquer-generals-zero-hour";
  const edition = "zero-hour-unbound";
  const saved = catalogIntegrationEntries();
  try {
    setCatalogIntegrations([[slug, { multiplayer: { adapterType: "virtual-lan", virtualLan: { requiresBroadcast: true, inGameSteps: ["Retail"] } } }]]);
    expect(lanPayloadFromDoc(slug, null).enabled).toBe(true);
    expect(getOfficialPartySteps(slug, null)).toEqual([]);
    expect(hostModesFor(slug, edition)).toEqual([]);
    expect(defaultHostMode(slug, edition)).toBeNull();
    expect(lanPayloadFromDoc(slug, null, null, edition).enabled).toBe(false);
    expect(lanPayloadFromDoc(slug, "self", null, edition).enabled).toBe(false);
    expect(getOfficialPartySteps(slug, null, edition).join(" ")).toContain("zerohourunbound.com/play");
  } finally {
    setCatalogIntegrations(saved);
  }
});

it("limits the Cold War preset reminder to the Arma 3 edition", () => {
  expect(lanPayloadFromDoc("arma-3", "self", null, "cold-war-rearmed-iii").steps.join(" ")).toContain("Cold War Rearmed");
  expect(lanPayloadFromDoc("arma-3", "self").steps.join(" ")).not.toContain("Cold War Rearmed");
});

it("keeps LAN discovery opt-in for Among Us and Trackmania", () => {
  for (const slug of ["among-us", "trackmania"]) {
    expect(hostModesFor(slug)).toContain("self");
    expect(getMultiplayerAdapter(slug).virtualLan?.requiresBroadcast).toBe(true);
    expect(lanPayloadFromDoc(slug, "self")).toMatchObject({ enabled:true, requiresHostReady:false });
    expect(lanPayloadFromDoc(slug, null).enabled).toBe(false);
  }
  expect(defaultHostMode("among-us")).toBeNull();
  expect(getOfficialPartySteps("among-us", null).join(" ")).toContain("code");
  expect(hostModesFor("trackmania")).toContain("dedicated");
});

it("keeps native PoolSim rooms and ARK hosting alongside optional local play", () => {
  expect(hostModesFor("panzer-marshal")).toEqual(["couch"]);
  expect(defaultHostMode("panzer-marshal")).toBe("couch");
  expect(defaultHostMode("poolsim")).toBeNull();
  expect(hostModeOptions("poolsim").map(o => o.mode)).toEqual(["native", "couch"]);
  expect(hostModeOptions("ark-survival-ascended").find(o => o.mode === "couch")?.hint).toContain("second pad");
  expect(defaultHostMode("ark-survival-ascended")).not.toBe("couch");
});
import {
  findOrphanedAdapters,
  getConnectArgsTemplate,
  getDefaultGamePort,
  getOfficialPartySteps,
  getHostedInGameSteps,
  getMultiplayerAdapter,
  MULTIPLAYER_ADAPTERS,
} from "./adapters";
import {
  canSelfHost,
  canUseCouch,
  couchCapableGameSlugs,
  couchOnlyGameSlugs,
  canUseDedicated,
  couchPayloadFromDoc,
  defaultHostMode,
  findHostModeConfigProblems,
  hostModeOptions,
  hostModesFor,
  isValidHostMode,
  publicLobbyPortFor,
  resolvedHostMode,
} from "./hostModes";
import { lanPayloadFromDoc } from "@/lib/virtualLan/provision";

it.each(["heavy-gear-ii","the-ur-quan-masters","star-wars-empire-at-war-gold-pack","descent","widelands","swat-4-gold-edition","star-wars-jedi-knight-jedi-academy","unreal-tournament","supreme-commander-gold-edition","seven-kingdoms-ancient-adversaries","s-t-a-l-k-e-r-clear-sky"])("keeps %s native until LAN is selected", slug => {
  expect(defaultHostMode(slug)).toBeNull();
  expect(hostModeOptions(slug).filter(x => x.available).map(x => x.mode)).toEqual(["native", "self"]);
  expect(lanPayloadFromDoc(slug, null).enabled).toBe(false);
  expect(getOfficialPartySteps(slug, null)).toHaveLength(2);
  expect(getOfficialPartySteps(slug, "self")).toEqual([]);
  const lan = lanPayloadFromDoc(slug, "self");
  expect(lan.enabled).toBe(true);
  expect(lan.requiresHostReady).toBe(false);
  expect(lan.steps.join(" ")).toContain("NetBird");
});

describe("host mode configuration", () => {
  it("keeps native lobbies selectable alongside streaming without storing a new host mode", () => {
    expect(hostModeOptions("double-dragon-trilogy").map(o => o.mode)).toEqual(["native", "couch"]);
    expect(defaultHostMode("double-dragon-trilogy")).toBeNull();
    expect(isValidHostMode("double-dragon-trilogy", "native")).toBe(false);
  });
  it("offers LAN-capable games a party network and only ready dedicated recipes a VPS room", () => {
    for (const slug of ["battlefield-1942-anthology", "aneurism-iv", "stardew-valley", "starbound", "necesse", "dont-starve-together", "factorio", "terraria", "vintage-story", "counter-strike-source", "barotrauma", "unturned"]) {
      expect(hostModesFor(slug)).toContain("self");
      expect(getMultiplayerAdapter(slug).virtualLan?.inGameSteps?.length).toBeGreaterThan(0);
    }
    for (const slug of ["vintage-story", "counter-strike-source", "terraria", "core-keeper", "factorio", "necesse", "barotrauma", "unturned", "rimworld-together", "trackmania"]) {
      expect(canUseDedicated(slug)).toBe(true);
      expect(lanPayloadFromDoc(slug, "dedicated").enabled).toBe(false);
      expect(getHostedInGameSteps(slug).length).toBeGreaterThan(0);
    }
    // A Klei token belongs to one owner, so a party has no server of its own to start.
    for (const slug of ["battlefield-1942-anthology", "aneurism-iv", "stardew-valley", "starbound", "risk-of-rain-2", "rimworld", "dont-starve-together"]) {
      expect(canUseDedicated(slug)).toBe(false);
    }
    expect(hostModesFor("stardew-valley")).toContain("couch");
    expect(hostModesFor("witchbrook")).toEqual([]);
    expect(hostModesFor("risk-of-rain-2-alloyed-collective")).toEqual([]);
  });

  it("offers the requested games their supported local and VPS party paths", () => {
    for (const slug of ["barotrauma", "necesse", "factorio", "counter-strike-source"]) {
      expect(hostModesFor(slug)).toContain("self");
      expect(hostModesFor(slug)).toContain("dedicated");
    }
    expect(hostModesFor("deus-ex-goty-edition", "playbound-hx-coop")).toContain("dedicated");
    expect(hostModesFor("deus-ex-goty-edition", "gmdx")).toEqual([]);
    expect(hostModesFor("soldier-of-fortune-platinum-edition", "openmerc")).toContain("dedicated");
    expect(hostModesFor("quake-ii-enhanced", "original")).toEqual(["dedicated"]);
    expect(hostModesFor("soldier-of-fortune-platinum-edition", "official")).toContain("dedicated");
    expect(hostModesFor("soldier-of-fortune-platinum-edition")).toContain("dedicated");
    expect(getHostedInGameSteps("soldier-of-fortune-platinum-edition")[0]).toContain("Platinum 1.07f");
    expect(hostModesFor("rimworld", "rimworld-together")).toContain("dedicated");
    expect(hostModesFor("rimworld")).not.toContain("dedicated");
    for (const slug of ["stardew-valley", "star-wars-galactic-battlegrounds-saga"]) {
      expect(hostModesFor(slug)).toContain("self");
      expect(hostModesFor(slug)).not.toContain("dedicated");
    }
  });

  it("uses the in-game host port for a self-hosted party", () => {
    const ports: Record<string, number> = {
      "stardew-valley": 24642,
      necesse: 14159,
      "dont-starve-together": 10999,
      factorio: 34197,
      "counter-strike-source": 27015,
      barotrauma: 27015,
      "star-wars-galactic-battlegrounds-saga": 2300,
      "deus-ex-goty-edition": 7790,
    };
    for (const [slug, port] of Object.entries(ports)) {
      expect(lanPayloadFromDoc(slug, "self").hostPort).toBe(port);
      expect(publicLobbyPortFor(slug)?.port).toBe(port);
    }
  });
  /*
   * The regression guard. A game typed `managed-server` that is not in
   * HOSTABLE_GAMES has no dedicated server to run and is not peer-hosted
   * either, so it resolves to no multiplayer at all — and nothing in the UI
   * distinguishes that from a single-player game.
   *
   * GoldenEye: Source and Mr. Boom both shipped in that state, Mr. Boom while
   * its own notes said no dedicated server existed. Failing the build is the
   * only thing that reliably catches it.
   */
  it("has no adapter that resolves to zero host modes by misconfiguration", () => {
    const problems = findHostModeConfigProblems();
    const readable = problems.map((p) => `${p.gameSlug}: ${p.problem}`).join("\n");
    expect(readable).toBe("");
  });

  it("offers both modes only when the game really supports both", () => {
    // Warzone 2100 is the case that motivated the picker: a VPS dedicated
    // server, a client that can also host, and a public master list.
    expect(hostModesFor("warzone-2100")).toEqual(["public", "self", "dedicated"]);
    expect(canSelfHost("warzone-2100")).toBe(true);
    expect(canUseDedicated("warzone-2100")).toBe(true);
  });

  it("treats a peer-hosted game as self-hostable without extra configuration", () => {
    // Marathon 2 has no dedicated server; peer hosting is
    // the only way it works, so it must not require a verification entry.
    expect(hostModesFor("marathon-2")).toEqual(["self"]);
    expect(canUseDedicated("marathon-2")).toBe(false);

    // AssaultCube: peer host in Multiplayer, plus VPS dedicated ac_server.
    expect(hostModesFor("assaultcube")).toEqual(["self", "dedicated", "public"]);
    expect(canSelfHost("assaultcube")).toBe(true);
    expect(canUseDedicated("assaultcube")).toBe(true);
    // Teeworlds: live server list, in-game listen host, plus automated VPS server.
    expect(hostModesFor("teeworlds")).toEqual(["public", "self", "dedicated"]);
    expect(canSelfHost("teeworlds")).toBe(true);
    expect(canUseDedicated("teeworlds")).toBe(true);
    expect(publicLobbyPortFor("teeworlds")).toEqual({ port: 8303, protocol: "udp" });
  });

  it("keeps YSoccer dedicated by default and offers local streaming separately", () => {
    // YSoccer runs a KryoNet dedicated server and its client only connects.
    expect(hostModesFor("ysoccer")).toEqual(["couch", "dedicated", "public"]);
    expect(defaultHostMode("ysoccer")).toBe("dedicated");
    expect(canSelfHost("ysoccer")).toBe(false);
  });

  it("offers TES3MP local, PlayBound dedicated, and public server hosting", () => {
    expect(hostModesFor("morrowind")).toEqual(["public", "self", "dedicated"]);
  });

  it("offers nothing for a game PlayBound does not run multiplayer for", () => {
    // League of Legends uses Riot's own networking end to end.
    expect(hostModesFor("league-of-legends")).toEqual([]);
    expect(defaultHostMode("league-of-legends")).toBeNull();
    expect(hostModeOptions("league-of-legends")).toEqual([]);
  });

  it("prefers a public dedicated server when the game has a live list", () => {
    expect(defaultHostMode("warzone-2100")).toBe("public");
    expect(defaultHostMode("openra")).toBe("public");
    expect(defaultHostMode("marathon-2")).toBe("self");
    expect(defaultHostMode("ysoccer")).toBe("dedicated");
  });

  it("rejects a mode the game does not support", () => {
    expect(isValidHostMode("ysoccer", "self")).toBe(false);
    expect(isValidHostMode("warzone-2100", "self")).toBe(true);
    // Untrusted input reaches this from the party API.
    expect(isValidHostMode("warzone-2100", "nonsense")).toBe(false);
    expect(isValidHostMode("warzone-2100", null)).toBe(false);
    expect(isValidHostMode("warzone-2100", 42)).toBe(false);
  });

  it("only offers a picker when there is a real choice", () => {
    // One option is not a choice; the UI hides the control in that case.
    expect(hostModeOptions("streets-of-rage-remake").length).toBe(1);
    expect(hostModeOptions("ysoccer").length).toBe(3);
    expect(hostModeOptions("warzone-2100").length).toBe(3);
  });

  it("offers public servers only when a real list exists", () => {
    expect(hostModesFor("openra")[0]).toBe("public");
    expect(hostModesFor("old-school-runescape")).toEqual(["public"]);
    // Steam concurrent count is not a server list.
    expect(hostModesFor("marathon-2")).toEqual(["self"]);
    expect(hostModesFor("league-of-legends")).toEqual([]);
  });

  it("keeps a live VPS room on dedicated when hostMode was never stored", () => {
    expect(resolvedHostMode("openra", null, { roomId: "room-1" })).toBe("dedicated");
    expect(resolvedHostMode("openra", null, {})).toBe("public");
    expect(resolvedHostMode("openra", "self", { roomId: "room-1" })).toBe("self");
  });

  it("supplies a public-lobby port for self-hostable games", () => {
    // Mr. Boom hosts through RetroArch netplay.
    expect(publicLobbyPortFor("mrboom")).toEqual({ port: 55435, protocol: "tcp" });
    /*
     * OpenTyrian 2000 does NOT go through RetroArch — it has its own built-in
     * peer-to-peer netplay. Per the engine's own --help, `-p/--net-port=PORT`
     * defaults to 1333 and the transport is UDP (it uses UDP hole punching to
     * avoid needing a forwarded port at all). This previously asserted
     * RetroArch's 55435/tcp, which the adapter has never claimed.
     */
    expect(publicLobbyPortFor("opentyrian-2000")).toEqual({ port: 1333, protocol: "udp" });
    // GoldenEye: Source is a Source sourcemod on the engine's default port.
    expect(publicLobbyPortFor("goldeneye-source")).toEqual({ port: 27015, protocol: "udp" });
  });

  it("derives the public-lobby port from the game-host catalog when undeclared", () => {
    // Not duplicated per adapter: a game listens on the same port whether the
    // VPS runs it or a player does.
    expect(publicLobbyPortFor("warzone-2100")).toEqual({ port: 2100, protocol: "both" });
  });

  it("has no port for a game that cannot be self-hosted at all", () => {
    expect(publicLobbyPortFor("league-of-legends")).toBeNull();
  });

  /*
   * 0 A.D. is published as `0ad` but HOSTABLE_GAMES and the agent both call it
   * `0-ad`. It used to carry two byte-identical adapter entries; now one entry
   * plus an alias. Both spellings still have to resolve identically, because
   * which one a call site uses is not something the caller thinks about.
   */
  it("resolves both spellings of 0 A.D. to the same configuration", () => {
    expect(getMultiplayerAdapter("0ad").adapterType).toBe("managed-server");
    expect(getMultiplayerAdapter("0-ad").adapterType).toBe("managed-server");
    expect(getMultiplayerAdapter("0-ad").gameSlug).toBe(getMultiplayerAdapter("0ad").gameSlug);
    expect(hostModesFor("0ad")).toEqual(hostModesFor("0-ad"));
  });

  it("hosts the live MOHAA parent through its OpenMOHAA edition adapter", () => {
    const parent = "medal-of-honor-allied-assault";
    expect(getMultiplayerAdapter(parent).gameSlug).toBe(parent);
    expect(getMultiplayerAdapter(parent).adapterType).toBe("managed-server");
    expect(canUseDedicated(parent)).toBe(true);
    // 333networks public list is preferred when present; VPS dedicated stays available.
    expect(hostModesFor(parent)).toEqual(["public", "dedicated"]);
    expect(defaultHostMode(parent)).toBe("public");
  });

  it("offers AssaultCube peer host and PlayBound dedicated", () => {
    expect(getMultiplayerAdapter("assaultcube").adapterType).toBe("managed-server");
    expect(getConnectArgsTemplate("assaultcube")).toEqual(["assaultcube://{host}:{port}"]);
    expect(getDefaultGamePort("assaultcube")).toBe(28763);
    expect(hostModesFor("assaultcube")).toEqual(["self", "dedicated", "public"]);
    expect(defaultHostMode("assaultcube")).toBe("dedicated");
  });

  it("defaults Re-Volt to the controllable VPS lobby while retaining player hosting", () => {
    expect(hostModesFor("re-volt-rvgl")).toContain("self");
    expect(hostModesFor("re-volt-rvgl")).toContain("couch");
    expect(hostModesFor("re-volt-rvgl")).toContain("dedicated");
    expect(defaultHostMode("re-volt-rvgl")).toBe("dedicated");
    expect(isValidHostMode("re-volt-rvgl", "couch")).toBe(true);
    expect(couchOnlyGameSlugs()).not.toContain("re-volt-rvgl");
    expect(couchCapableGameSlugs()).toContain("re-volt-rvgl");
    expect(couchPayloadFromDoc("re-volt-rvgl", "couch", { status: "ready" }).enabled).toBe(true);
  });

  it("still falls back to `official` for a genuinely unknown game", () => {
    // The alias lookup must not turn an unknown slug into a match.
    expect(getMultiplayerAdapter("not-a-real-game").adapterType).toBe("official");
  });
});

describe("orphaned adapters", () => {
  /*
   * Deliberately not pinned to a specific game. This first asserted on
   * "openlara" — the case that prompted the check, after it became the engine
   * behind Tomb Raider 1+2+3 — and broke the moment that adapter was cleaned
   * up, which is the wrong reason for a test to fail. Any real adapter absent
   * from the catalog should report.
   */
  it("reports an adapter whose game left the catalog", () => {
    const live = ["warzone-2100", "freedoom"];
    const orphans = findOrphanedAdapters(live);
    expect(orphans).toContain("mrboom");
    expect(orphans).not.toContain("warzone-2100");
    expect(orphans).not.toContain("freedoom");
  });

  it("does not report deliberate aliases or folded-in editions", () => {
    const orphans = findOrphanedAdapters(["warzone-2100"]);
    for (const expected of [
      "0-ad",
      "marathon",
      "alephone",
      "aleph-one",
      "keeperfx",
      "tes3mp",
      "assaultcube",
    ]) {
      expect(orphans).not.toContain(expected);
    }
  });

  it("reports nothing when every adapter names a live game", () => {
    const live = Object.keys(MULTIPLAYER_ADAPTERS);
    expect(findOrphanedAdapters(live)).toEqual([]);
  });

  it("is case-insensitive about catalog slugs", () => {
    expect(findOrphanedAdapters(["WARZONE-2100"])).not.toContain("warzone-2100");
  });
});

describe("couch mode", () => {
  it("offers only couch streaming for BBLL's local 1v1 matches", () => {
    expect(hostModesFor("bastante-bueno-lucha-libre")).toEqual(["couch"]);
    expect(defaultHostMode("bastante-bueno-lucha-libre")).toBe("couch");
    expect(couchOnlyGameSlugs()).toContain("bastante-bueno-lucha-libre");
  });
  /*
   * Streets of Rage Remake is a 2011 Bennu game with no network code at all:
   * two players share one keyboard and two pads. Before couch mode existed it
   * had no host modes, so hostModeOptions returned an empty list and a party
   * formed around it could do nothing.
   */
  it("gives a game with no networking somewhere to play", () => {
    expect(canUseCouch("streets-of-rage-remake")).toBe(true);
    expect(hostModesFor("streets-of-rage-remake")).toEqual(["couch"]);
    expect(defaultHostMode("streets-of-rage-remake")).toBe("couch");
  });

  it("routes Metal Slug Remake's local co-op through couch mode", () => {
    expect(canUseCouch("metal-slug-remake")).toBe(true);
    expect(hostModesFor("metal-slug-remake")).toEqual(["couch"]);
    expect(defaultHostMode("metal-slug-remake")).toBe("couch");
  });

  it("routes X-Men Arcade Remake's local 4P through couch mode", () => {
    expect(canUseCouch("x-men-arcade-remake")).toBe(true);
    expect(hostModesFor("x-men-arcade-remake")).toEqual(["couch"]);
    expect(defaultHostMode("x-men-arcade-remake")).toBe("couch");
  });

  it("routes TMNT Rescue-Palooza's local 4P through couch mode", () => {
    expect(canUseCouch("tmnt-rescue-palooza")).toBe(true);
    expect(hostModesFor("tmnt-rescue-palooza")).toEqual(["couch"]);
    expect(defaultHostMode("tmnt-rescue-palooza")).toBe("couch");
  });

  it("routes Relic Hunters Zero Remix's local 2P through couch mode", () => {
    expect(canUseCouch("relic-hunters-zero-remix")).toBe(true);
    expect(hostModesFor("relic-hunters-zero-remix")).toEqual(["couch"]);
    expect(defaultHostMode("relic-hunters-zero-remix")).toBe("couch");
  });

  it("routes Lovers in a Dangerous Spacetime's local crew through couch mode", () => {
    expect(canUseCouch("lovers-in-a-dangerous-spacetime")).toBe(true);
    expect(hostModesFor("lovers-in-a-dangerous-spacetime")).toEqual(["couch"]);
    expect(defaultHostMode("lovers-in-a-dangerous-spacetime")).toBe("couch");
  });

  it("is the only option, so the picker stays hidden", () => {
    const available = hostModeOptions("streets-of-rage-remake").filter((o) => o.available);
    expect(available.map((o) => o.mode)).toEqual(["couch"]);
  });

  it("is not offered to games that actually have online play", () => {
    expect(canUseCouch("openra")).toBe(false);
    expect(hostModesFor("openra")).not.toContain("couch");
  });

  it("survives a round trip through the party document", () => {
    expect(isValidHostMode("streets-of-rage-remake", "couch")).toBe(true);
    expect(resolvedHostMode("streets-of-rage-remake", "couch", null)).toBe("couch");
    // A party created before couch mode stored null and must still resolve.
    expect(resolvedHostMode("streets-of-rage-remake", null, null)).toBe("couch");
  });

  it("rejects a mode the game does not have", () => {
    expect(isValidHostMode("streets-of-rage-remake", "dedicated")).toBe(false);
    expect(isValidHostMode("openra", "couch")).toBe(false);
  });

  it("publishes the couch-only slugs so a picker can mark them", () => {
    const slugs = couchOnlyGameSlugs();
    expect(slugs).toContain("streets-of-rage-remake");
    // Every slug it names must actually resolve to couch, or the picker would
    // label a game the party then cannot set to couch mode.
    for (const slug of slugs) {
      expect(canUseCouch(slug)).toBe(true);
      expect(hostModesFor(slug)).toEqual(["couch"]);
    }
    // Sorted, so the list does not reorder between responses.
    expect(slugs).toEqual([...slugs].sort());
  });

  it("enables the payload only for a couch party, and carries the code", () => {
    const ready = couchPayloadFromDoc("streets-of-rage-remake", "couch", {
      status: "ready",
      joinCode: "AB3D",
      joinUrl: "https://playbound.club/c/AB3D",
    });
    expect(ready.enabled).toBe(true);
    expect(ready.joinCode).toBe("AB3D");

    // An online game must never render the controller panel, even if a stale
    // couch document is sitting on the party.
    const online = couchPayloadFromDoc("openra", "dedicated", {
      status: "ready",
      joinCode: "AB3D",
    });
    expect(online.enabled).toBe(false);
    expect(online.joinCode).toBeNull();
  });
});

it("runs a Firestorm party on a PlayBound server and joins by address", () => {
  expect(hostModesFor("firestorm")).toEqual(["dedicated"]);
  expect(getConnectArgsTemplate("firestorm")).toEqual(["{host}:{port}"]);
  expect(getHostedInGameSteps("firestorm")[0]).toContain("Join Game");
  expect(getOfficialPartySteps("firestorm", null).join(" ")).toContain("server name");
});

it("lets the standard MWLL client join by server name without advertising a rental or a mod", async () => {
  const slug = "mechwarrior-living-legends";
  const { getPartyHostableGame, partyDedicatedPlayerLimit } = await import("../gameHost/catalog");
  const { partyBrowserName } = await import("../gameHost/partyLimits");
  const { rentalProfileAllowed } = await import("../dedicatedHosting/pendingGames");
  expect(hostModesFor(slug)).toContain("dedicated");
  expect(getPartyHostableGame(slug, "official")).toMatchObject({ defaultPort: 28560, portEnd: 28569, protocol: "udp" });
  expect(getPartyHostableGame(slug, "unverified")).toBeNull();
  expect(getPartyHostableGame("firestorm", "unverified")).toBeNull();
  expect(rentalProfileAllowed(slug + ":base")).toBe(false);
  expect(partyDedicatedPlayerLimit(slug, 64)).toBe(32);
  expect(getHostedInGameSteps(slug).join(" ")).toContain("Internet Games");
  const title = "Friday's squad with a much longer name!";
  const name = partyBrowserName(title, "0123456789abcdef");
  expect(name).toMatch(/^[A-Za-z0-9 ._-]{1,23}-abcdef$/);
  expect(name).not.toEqual(partyBrowserName(title, "0123456789abcde0"));
  expect(partyBrowserName("!!", "abcdef")).toBe("PlayBound-abcdef");
});

it.each([
  ["sbox", "numeric lobby ID"],
  ["battalion-legacy", "server browser"],
  ["dysterra", "world name"],
  ["no-love-lost", "session name"],
  ["mount-and-blade-ii-bannerlord", "Custom Server List"],
])("coordinates %s through the game without promising a hosted room", (slug, step) => {
  expect(getOfficialPartySteps(slug, null).join(" ")).toContain(step);
  expect(getOfficialPartySteps(slug, null, "unverified")).toEqual([]);
  expect(hostModesFor(slug)).not.toContain("dedicated");
});

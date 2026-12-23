import { expect, it } from "vitest";
import { hostGames, forgeGames } from "../dedicatedHosting/hostGames";
import { agentCapacity, agentMix, packageOptions } from "../dedicatedHosting/planner";
import { canJoinMachineServer } from "../multiplayer/hostModes";
import { managedHostAllowed, operation, report } from "./registry";

for (const [recipe, spec] of Object.entries(hostGames)) {
  const [slug, edition = ""] = recipe.split(":");
  const game = { slug, edition, key: recipe };
  it(
    recipe + " can be planned and controlled on exactly the supported hosts",
    () => {
      const count = "rooms" in spec ? spec.rooms : 10;
      expect(agentCapacity({ os: "ubuntu" }, game, 6)).toBe("requiresData" in spec ? 0 : count);
      expect(agentCapacity({ os: "ubuntu", games:[recipe] }, game, 6)).toBe(count);
      expect(agentCapacity({ os: "windows" }, game, 6)).toBe(
        "windows" in spec ? 1 : 0,
      );
      expect(agentCapacity({ os: "ubuntu", games: [] }, game, 6)).toBe(0);
      if ("windowsPrepared" in spec) {
        expect(agentCapacity({ os: "windows", games: [recipe] }, game, 6)).toBe(1);
        expect(agentCapacity({ os: "windows", games: ["openarena"] }, game, 6)).toBe(0);
      }
      if ("max" in spec) {
        expect(agentCapacity({ os: "ubuntu" }, game, spec.max + 1)).toBe(0);
        expect(
          operation.safeParse({
            action: "configure",
            game: recipe,
            limit: spec.max + 1,
          }).success,
        ).toBe(false);
      }
      if ("rooms" in spec)
        expect(
          operation.safeParse({
            action: "start",
            game: recipe,
            room: spec.rooms + 1,
          }).success,
        ).toBe(false);
      const min = "min" in spec ? spec.min : 1;
      expect(
        operation.safeParse({
          action: "configure",
          game: recipe,
          room: 1,
          limit: min,
        }).success,
      ).toBe(!("lobby" in spec));
      expect(
        operation.safeParse({
          action: "configure",
          game: recipe,
          room: 1,
          limit: min - 1,
        }).success,
      ).toBe(false);
      for (const map of spec.maps)
        expect(
          operation.safeParse({
            action: "map",
            game: recipe,
            room: "rooms" in spec ? spec.rooms : 10,
            map,
          }).success,
        ).toBe(true);
      expect(canJoinMachineServer(slug, edition || null)).toBe(!("access" in spec && !spec.access.length));
      expect(managedHostAllowed(recipe as keyof typeof hostGames, "windows", "start")).toBe(
        "windows" in spec || "windowsPrepared" in spec,
      );
    },
  );
}
it("keeps DDNet and Teeworlds in independent server ranges", () => {
  const games = [
    { key: "base", slug: "teeworlds", edition: "" },
    { key: "dd", slug: "teeworlds", edition: "ddnet" },
  ];
  const rows = games.map((g) => ({ key: g.key, count: 10, players: 4 }));
  expect(agentMix({ games }, rows, { os: "ubuntu" }, true)).toBe(1);
  expect(
    agentMix({ games }, rows, { os: "ubuntu", games: ["teeworlds"] }, true),
  ).toBe(0);
});

it.each([
  ["rimworld", "rimworld-together"],
  ["rollercoaster-tycoon", "openrct2"],
])("limits %s machine joins to the networked edition", (slug, edition) => {
  expect(canJoinMachineServer(slug, edition)).toBe(true);
  for (const other of [null, "base", "other"]) {
    expect(canJoinMachineServer(slug, other)).toBe(false);
  }
});

it("allows 24 slots for Reborn without raising other rooms", () => {
  const input = {game:"battlefield-1943:reborn", action:"configure", limit:24};
  const game = { key: input.game, slug: "battlefield-1943", edition: "reborn" };
  for (const os of ["windows","ubuntu"]) {
    const host = { os, games:[input.game] };
    expect(agentCapacity(host,game,24)).toBeGreaterThan(0);
    expect(agentCapacity(host,game,25)).toBe(0);
    expect(agentCapacity({os},game,24)).toBe(0);
    expect(agentCapacity({os},{slug:"openarena",key:"openarena",edition:""},17)).toBe(0);
  }
  expect(operation.safeParse(input).success).toBe(true);
  expect(operation.safeParse({...input,game:"openarena"}).success).toBe(false);
  const status = {online:true,port:18300,map:"wake",limit:24,players:19,bots:5,free:2048};
  expect(report.safeParse(status).success).toBe(true);
  expect(report.safeParse({...status,port:27960}).success).toBe(false);
});

it("limits managed map changes to the installed Windows engine", () => {
  for (const [id,map] of [["wolfenstein-enemy-territory","oasis"],["freedoom:zandronum","map01"]] as const) {
    expect(operation.safeParse({game:id,action:"map",map}).success).toBe(true);
    expect(managedHostAllowed(id,"ubuntu","start",map)).toBe(false);
    expect(managedHostAllowed(id,"windows","map",map)).toBe(true);
    expect(operation.safeParse({game:id,action:"map",map:"fueldump"}).success).toBe(false);
  }
});

it("keeps BombSquad settings on its Windows agent", () => {
  expect(managedHostAllowed("bombsquad","windows","configure")).toBe(true);
  expect(managedHostAllowed("bombsquad","ubuntu","configure")).toBe(false);
  expect(managedHostAllowed("bombsquad",undefined,"start")).toBe(false);
  expect(operation.safeParse({game:"bombsquad",action:"configure",limit:9}).success).toBe(false);
});

it("restricts Open Fortress to lifecycle controls on both systems", () => {
  for (const system of ["windows", "ubuntu"]) {
    for (const action of ["start", "stop", "restart", "status"])
      expect(managedHostAllowed("team-fortress-2:open-fortress",system,action)).toBe(true);
    for (const action of ["configure", "map", "backup", "restore"])
      expect(managedHostAllowed("team-fortress-2:open-fortress",system,action)).toBe(false);
  }
});

it("limits owner-imported Windows servers to starting and stopping", () => {
  for (const id of ["valheim","palworld","rust","project-zomboid","7-days-to-die","satisfactory","team-fortress-2","counter-strike-source","core-keeper","necesse","ark-survival-evolved","barotrauma","team-fortress-2:tf2-classified","fistful-of-frags","no-more-room-in-hell","enshrouded","alien-swarm:alien-swarm-reactive-drop","renegade-x"] as const) {
    for (const action of ["start","stop","restart","status"])
      expect(managedHostAllowed(id,"windows",action)).toBe(true);
    for (const action of ["configure","backup","restore"]) {
      expect(managedHostAllowed(id,"windows",action)).toBe(false);
      expect(managedHostAllowed(id,"ubuntu",action)).toBe(true);
    }
  }
});

for (const [key, spec] of Object.entries(forgeGames)) {
  it(key + " checks Ubuntu runtime availability", () => {
    const [slug, edition = ""] = key.split(":");
    const game = { key, slug, edition };
    expect(agentCapacity({ os: "ubuntu" }, game, 6)).toBe("ubuntuBundle" in spec && !("requiresData" in spec) ? 1 : 0);
    expect(agentCapacity({ os: "windows", games: [key] }, game, 6)).toBe("windows" in spec || "windowsPrepared" in spec ? 1 : 0);
    expect(agentCapacity({ os: "ubuntu", games: [key] }, game, 6)).toBe(1);
    for (const action of ["start", "status", "restart", "stop"]) {
      expect(operation.safeParse({ game: key, room: 1, action }).success).toBe(true);
      expect(operation.safeParse({ game: key, room: 2, action }).success).toBe(false);
    }
    expect(operation.safeParse({ game: key, action: "configure", limit: 6 }).success).toBe("windows" in spec);
    expect(operation.safeParse({ game: key, action: "restore" }).success).toBe("windows" in spec);
    expect(canJoinMachineServer(slug, edition || null)).toBe(spec.access.length > 0);
  });
}

it("shows the standard and prepared host choices across the full catalog", () => {
  for (const [key, spec] of Object.entries({...hostGames, ...forgeGames})) {
    const [slug, edition = ""] = key.split(":");
    const data = { games: [{key, slug, edition}] };
    const rows = [{ key, players:6, count:1 }];
    expect(packageOptions(data, rows, true), key).toEqual({
      standard: [
        ...(("managed" in spec && !("ubuntuBundle" in spec)) || "requiresData" in spec ? [] : ["ubuntu"]),
        ...("windows" in spec ? ["windows"] : []),
      ],
      prepared: ("managed" in spec && !("ubuntuBundle" in spec)) || "requiresData" in spec,
    });
    const max = "max" in spec ? spec.max : 16;
    const windowsMax = "windowsMax" in spec ? spec.windowsMax : max;
    const overLimit = Math.max(max, windowsMax) + 1;
    expect(packageOptions(data, [{key, players:overLimit, count:1}], true), key).toEqual({standard:[], prepared:false});
    expect(agentCapacity({ os:"ubuntu", games:[key] }, data.games[0], max), key).toBeGreaterThan(0);
    if (key === "battlefield-1943:reborn")
      expect(packageOptions(data, [{key, players:24, count:1}], true)).toEqual({standard:[], prepared:true});
  }
});

it("plans published editions against exact agent capabilities, even on older hosts", () => {
  for(const [key,id] of [
    ["deus-ex-goty-edition:playbound-hx-coop","deus-ex-goty-edition:hx-coop"],
    ["medal-of-honor-allied-assault:openmohaa","medal-of-honor-allied-assault"],
    ["morrowind:tes3mp","morrowind"],
    ["arma-cold-war-assault-remastered:csla-ii","arma-cold-war-assault-remastered:csla-ii"],
    ["arma-cold-war-assault-remastered:fdfmod","arma-cold-war-assault-remastered:fdfmod"],
    ["soldier-of-fortune-platinum-edition:openmerc","soldier-of-fortune-platinum-edition:openmerc"],
  ]){
    const [slug,edition]=key.split(":");
    const host = {os:"ubuntu", games:[id]};
    expect(agentCapacity(host,{key,slug,edition},6),key).toBeGreaterThan(0);
    expect(agentCapacity(host,{key,slug,edition:"other"},6),key).toBe(0);
    expect(canJoinMachineServer(slug,edition),key).toBe(true);
  }
});

it("restricts RVGL lobby inputs and previews to the Ubuntu online edition", () => {
  const game = "re-volt-rvgl:rvgl-online";
  const op = { game, action: "rvgl", input: { type: "click", x: 639, y: 479 } };
  expect(managedHostAllowed(game, "ubuntu", op.action)).toBe(true);
  expect(managedHostAllowed(game, "windows", op.action)).toBe(false);
  expect(operation.safeParse(op).success).toBe(true);
  for (const input of [{type:"preview"}, {type:"key", key:"Return"}])
    expect(operation.safeParse({...op,input}).success).toBe(true);
  for (const patch of [{game:"openarena"}, {room:2}, {action:"start"}, {input:undefined},
    {input:{...op.input,x:640}}, {input:{type:"key",key:"Alt+Tab"}}, {input:{type:"preview",window:"root"}}])
    expect(operation.safeParse({...op,...patch}).success).toBe(false);
  const status = {online:true,port:2310,map:null,players:null,bots:null,free:2048,frame:"/9j/2Q=="};
  expect(report.safeParse(status).success).toBe(true);
  for (const patch of [{port:27960}, {frame:"file:///some/path"}, {frame:"/9j/"+"a".repeat(135000)}])
    expect(report.safeParse({...status,...patch}).success).toBe(false);
});

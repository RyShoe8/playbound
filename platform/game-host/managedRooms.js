import { roomRules,sourceCommands } from "./roomRules.js";
import { createRequire } from "node:module";
import { worldRooms } from "./worldRooms.js";
import { factoryReady } from "./customerRuntime.js";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { utMaps } from "./ut99.js";

const source = createRequire(import.meta.url)("./sourceRooms.json");
const nativeTrials = createRequire(import.meta.url)("./stagingGames.json");
const profiles = {
  ddnet: {port:28460,end:28469,stride:1,cap:64,maps:nativeTrials.find(game=>game.slug==="ddnet").maps,binary:"DDNet-Server",edition:"ddnet"},
  openrct2: {port:11753,end:11762,stride:1,cap:16,maps:["default"],binary:"usr/bin/openrct2-cli",protocol:"tcp",edition:"openrct2"},
  ...Object.fromEntries(Object.entries(worldRooms).map(([slug,spec]) => [slug, {
    ...spec, maps:["default"], span:spec.stride,
    binary:"/usr/local/libexec/playbound-isolated-"+slug+"-data-v1/"+spec.engine,
  }])),
  valheim: {port:32456,end:32483,stride:3,maps:["default"],cap:10,fixed:true,binary:"/usr/local/libexec/playbound-isolated-valheim-data-v1/valheim_server.x86_64"},
  "sonic-robo-blast-2-kart": {port:5029,end:5049,stride:1,maps:["default"],cap:16,binary:"srb2kart"},
  openspades: {port:32887, end:32905, stride:2, maps:["classicgen","random"], cap:32, binary:"lib/piqueserver/__main__.py"},
  "unreal-tournament": {port:27770, end:27788, stride:2, maps:utMaps, cap:16, binary:"System/ucc-bin"},
  ...Object.fromEntries(Object.entries(source).map(([key, spec]) => [key, {...spec, end:spec.port+9, stride:1}])),
};
export const managedGames = Object.freeze(Object.keys(profiles));

function check(slug, port, ctx) {
  const spec = profiles[slug];
  if (!ctx.customerOwned || !ctx.managed || ctx.identityProfile !== slug+"-unix-v1" || ctx.testSpawn ||
      ctx.mod || (spec.edition ? ctx.editionSlug!==spec.edition : ctx.editionSlug && !["base","official"].includes(ctx.editionSlug)) ||
      !Number.isInteger(port) || port<spec.port || port>spec.end || (port-spec.port)%spec.stride)
    throw Error("Isolated managed room required");
  const s = ctx.settings || {};
  const map = s.map ?? spec.maps[0];
  const maxPlayers = s.maxPlayers ?? s.sv_maxplayers ?? spec.cap;
  if (!spec.maps.includes(map) || !Number.isInteger(maxPlayers) || maxPlayers<2 || maxPlayers>spec.cap || (spec.fixed && maxPlayers!==spec.cap))
    throw Error("Invalid managed map or player limit");
  const config = {name:String(ctx.name || "PlayBound").replace(/[^A-Za-z0-9 ._-]/g,"").trim().slice(0,30)||"PlayBound", map, maxPlayers};
  if (spec.game) {
    const limit = s.mp_timelimit ?? 0;
    if (!Number.isInteger(limit) || limit<0 || limit>600 || !/^[A-Za-z0-9_-]{24,64}$/.test(ctx.rconPassword || ""))
      throw Error("Missing console credential or invalid time limit");
    Object.assign(config, {mp_timelimit:limit, rconPassword:ctx.rconPassword});
  } else if (slug==="openspades") {
    config.gameMode = s.gameMode ?? "ctf";
    if (!["ctf","tc"].includes(config.gameMode)) throw Error("Invalid OpenSpades mode");
  }
  const rules=roomRules(slug,s);
  if(Object.keys(rules).length) config.rules=rules;
  return config;
}

export function managedRecipes(root) {
  return Object.fromEntries(managedGames.filter(slug => slug !== "sonic-robo-blast-2-kart").map(slug => {
    const spec = profiles[slug];
    return [slug, {
      portStart:spec.port, portEnd:spec.end + (spec.span ? spec.span-1 : slug==="valheim" ? 2 : Number(slug==="unreal-tournament")),
      portSpan:spec.span || (slug==="valheim"?3:slug==="unreal-tournament"?2:1), portStride:spec.stride, protocol:spec.protocol || "udp",
      binaries:[spec.binary.startsWith("/") ? spec.binary : path.join(root,slug,spec.binary)], startupReadyTimeoutMs:spec.span?360000:slug==="valheim"?180000:90000,
      ...(spec.span ? {shutdownSignal:"SIGINT",shutdownSignalGraceMs:45000} : slug==="valheim" ? {shutdownSignal:"SIGINT",shutdownSignalGraceMs:30000} : {}),
      ...(["rust","ark-survival-evolved"].includes(slug) ? {async waitReady(room, child, timeout, query) {
        const deadline = Date.now()+timeout;
        while (child.exitCode == null && !child.signalCode && Date.now()<deadline) {
          if (await query(room)) return true;
          await delay(1500);
        }
        return false;
      }, readinessRequirement:"answer the dedicated server query"} : {}),
      ...(slug==="satisfactory" ? {async waitReady(room, child, timeout) {
        const deadline = Date.now()+timeout;
        while (child.exitCode == null && !child.signalCode && Date.now()<deadline) {
          if (await factoryReady(room)) return true;
          await delay(2500);
        }
        return false;
      }, readinessRequirement:"confirm factory administrator ownership"} : {}),
      cwd:()=>"/", args(port,ctx){ check(slug,port,ctx); return []; },
      ...(spec.game ? {rcon:"source", afterStartCommands:ctx=>["mp_timelimit "+(ctx.settings?.mp_timelimit??0),...sourceCommands(slug,ctx.settings)]} : {}),
    }];
  }));
}

export function managedConfig(slug, port, ctx, binary, args) {
  if (!managedGames.includes(slug) || binary!==(path.isAbsolute(profiles[slug].binary) ? profiles[slug].binary : path.join("/opt/playbound-host/games",slug,profiles[slug].binary)) ||
      !Array.isArray(args) || args.length) throw Error("Unexpected customer engine");
  return check(slug,port,ctx);
}

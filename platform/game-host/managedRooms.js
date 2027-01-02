import { roomRules,sourceCommands } from "./roomRules.js";
import { createRequire } from "node:module";
import { worldRooms } from "./worldRooms.js";
import { factoryReady } from "./customerRuntime.js";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { readFileSync } from "node:fs";
import { utMaps } from "./ut99.js";
import { PARTY_RENTALS, isPartyRental } from "./partyRentals.js";

const source = createRequire(import.meta.url)("./sourceRooms.json");
const nativeTrials = createRequire(import.meta.url)("./stagingGames.json");
const profiles = {
  "renegade-x": {port:28500, end:28506, stride:3, span:3, cap:8, binary:"Binaries/Win64/UDK.exe", maps:["CNC-Canyon"]},
  firestorm: {port:28520, end:28547, stride:3, span:3, cap:16, binary:"Binaries/Win64/UDK.exe", maps:["CQ-Rift", "CQ-Fissure", "CQ-Pharaoh", "CQ-Phoenix", "CQ-ScrinSite", "CQ-Snofall", "CQ-StormPoint", "CQ-Wasteland", "CQ-FiringRange"]},
  "unfortunate-spacemen": {"port": 28490, "end": 28498, "stride": 2, "span": 2, "cap": 16, "binary": "UnfortunateSpacemen/Binaries/Win64/UnfortunateSpacemenServer.exe", "maps": ["default"]},
  "alien-swarm-reactive-drop": {"port": 28480, "end": 28489, "stride": 1, "cap": 8, "game": "reactivedrop", "binary": "srcds_console.exe", "maps": ["lobby", "asi-jac1-landingbay_01", "asi-jac2-deima", "asi-jac1-landingbay_02", "asi-jac3-rydberg", "asi-jac4-residential", "asi-jac6-sewerjunction", "asi-jac7-timorstation", "dm_deima", "dm_desert", "dm_residential", "dm_testlab", "rd-acc1_infodep", "rd-acc2_powerhood", "rd-acc3_rescenter", "rd-acc4_confacility", "rd-acc5_j5connector", "rd-acc6_labruins", "rd-acc_complex", "rd-area9800lz", "rd-area9800pp1", "rd-area9800pp2", "rd-area9800wl", "rd-bio1operationx5", "rd-bio2invisiblethreat", "rd-bio3biogenlabs", "rd-bonus10_sewrev", "rd-bonus11_synrev", "rd-bonus12_rydrev", "rd-bonus13_deimrev", "rd-bonus14_cargrev", "rd-bonus15_landrev", "rd-bonus_mission1", "rd-bonus_mission2", "rd-bonus_mission3", "rd-bonus_mission4", "rd-bonus_mission5", "rd-bonus_mission6", "rd-bonus_mission7", "rd-ht-marine_academy", "rd-lan1_bridge", "rd-lan2_sewer", "rd-lan3_maintenance", "rd-lan4_vent", "rd-lan5_complex", "rd-nh01_logisticsarea", "rd-nh02_platformxvii", "rd-nh03_groundworklabs", "rd-ocs1storagefacility", "rd-ocs2landingbay7", "rd-ocs3uscmedusa", "rd-par1unexpected_encounter", "rd-par2hostile_places", "rd-par3close_contact", "rd-par4high_tension", "rd-par5crucial_point", "rd-reduction1", "rd-reduction2", "rd-reduction3", "rd-reduction4", "rd-reduction5", "rd-reduction6", "rd-res1forestentrance", "rd-res2research7", "rd-res3miningcamp", "rd-res4mines", "rd-tft1desertoutpost", "rd-tft2abandonedmaintenance", "rd-tft3spaceport", "rd-til1midnightport", "rd-til2roadtodawn", "rd-til3arcticinfiltration", "rd-til4area9800", "rd-til5coldcatwalks", "rd-til6yanaurusmine", "rd-til7factory", "rd-til8comcenter", "rd-til9syntekhospital"], "edition": "alien-swarm-reactive-drop"},
  "tf2-classified": {"port": 28470, "end": 28479, "stride": 1, "cap": 32, "game": "tf2classified", "binary": "srcds_linux64", "maps": ["ctf_2fort", "4koth_frigid", "4arena_flask", "4arena_floodgate", "4dom_hydro", "4dom_krepost", "4plr_sisyphus", "arena_badlands", "arena_granary", "arena_lumberyard", "arena_nucleus", "arena_offblast_final", "arena_ravine", "arena_sawmill", "arena_watchtower", "arena_well", "cp_5gorge", "cp_amaranth", "cp_badlands", "cp_coldfront", "cp_degrootkeep", "cp_dustbowl", "cp_egypt_final", "cp_fastlane", "cp_foundry", "cp_freight_final1", "cp_furnace_rc", "cp_gorge", "cp_granary", "cp_gravelpit", "cp_gullywash", "cp_junction_final", "cp_manor_event", "cp_mountainlab", "cp_powerhouse", "cp_steel", "cp_tidal_v4", "cp_well", "cp_yukon_final", "ctf_doublecross", "ctf_landfall", "ctf_pelican_peak", "ctf_sawmill", "ctf_turbine", "ctf_well", "dom_oilcanyon", "dom_railway", "dom_sawtooth", "koth_badlands", "koth_harvest_event", "koth_harvest_final", "koth_lakeside_final", "koth_nucleus", "koth_sawmill", "koth_viaduct", "pl_badwater", "pl_barnblitz", "pl_frontier_final", "pl_goldrush", "pl_hoodoo_final", "pl_jinn", "pl_thundermountain", "pl_upward", "plr_hightower", "plr_nightfall_final", "plr_pipeline", "tc_hydro", "td_caper", "td_sunnyside", "td_sunnyside_event", "vip_avanti", "vip_badwater", "vip_harbor", "vip_mineside", "vip_trainyard", "vipr_2bridge", "vipr_chopper", "vipr_drizzle", "vipr_drizzle_event"], "edition": "tf2-classified"},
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
  ...PARTY_RENTALS,
};
export const firestormRoom = profiles.firestorm;
export const managedGames = Object.freeze(Object.keys(profiles));

// The agent supplies the audit identity. No caller-selected room or save can be reused.
// Disposable worlds still run through the rental supervisor. Bind an ephemeral
// password to this exact test room, using the same public key as rentalToken.ts.
import { createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
const auditPublicKey = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAypMTq/xr4CgY8sk5Btm0
3NDzWvage6LRgy2B/Ey7qVxa1e3PQht+n9mWky5UU90Uh+ZGnausTQ/IL62dzmS6
TXVDdiWb65ojRPNDINUWNG48XAWaZXH2zkn9r5TWcayuE9H4DxH/wVc/CvE3BlZ8
JThKmCkrOUDXEa1FrwkvDu5R3YjOhSt76yvzkopOq7YxUGal0EjbD3YcEY8fpk4k
XldRFLGREVkgDoSrtddp2Ddw+8fBOMQLjIzAXnsIl5dPYgbEYo4wPValrvpJN9cp
f1uTfkcDtqnNcLskxCaAA//6xFkW7/zIVDsJRBNdV/rTOnORXxCRz4H2uTeEyUFi
LSYjpLYpr5grpaF2MPoc2jCU+alvK+kkQ0qP37+VMsUyteI/DSnGiEzWBsouPZ3V
spDKOhULqIh6MwcP63UyeFUgJyEPo1EFLIyhuzA0AtixXNO5B+kxk5a8NHCoDgvK
Wz2WYTe6Ljbo74CEQQilvagvT7/atl8NYq/IfNGpJFAZAgMBAAE=
-----END PUBLIC KEY-----`;
// Only the admin startup test uses this operator credential. Customer rooms
// must still provide their own sealed token. Never forward the file or its
// contents through the service environment, request body or test results.
export function spacemenTestToken(directory = process.env.CREDENTIALS_DIRECTORY) {
  if (!directory) return null;
  try {
    const config = readFileSync(path.join(directory, "spacemen-test.env"), "utf8");
    return config.match(/^SPACEMEN_GSLT_1=["']?([a-fA-F0-9]{32})["']?\r?$/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

function sealTestPassword(slug, id, value = randomBytes(12).toString("hex")) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const label = Buffer.from(slug + ":" + id);
  const sealed = publicEncrypt({key:auditPublicKey, oaepHash:"sha256", oaepLabel:label}, key);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(label);
  const body = cipher.update(value);
  return Buffer.concat([sealed, iv, body, cipher.final(), cipher.getAuthTag()]).toString("base64");
}
export function managedTestOptions(slug, id, park, steamToken = null, rental = false) {
  // The supervisor uses the host's registered server account for community checks.
  if (slug === "aneurism-iv") {
    if (!/^[a-f0-9]{24}$/.test(id)) throw Error("Invalid test identity");
    return {communityServerId:id, partyId:null, customerOwned:false};
  }
  const spec = profiles[slug];
  if (!managedGames.includes(slug) || slug === "sonic-robo-blast-2-kart" || (isPartyRental(slug) && !rental)) return {};
  if (!/^[a-f0-9]{24}$/.test(id)) throw Error("Invalid test identity");
  return {
    communityServerId: id, partyId: null, customerOwned: true,
    identityProfile: slug+"-unix-v1", editionSlug: spec.edition || null,
    ...(slug === "unfortunate-spacemen" && typeof steamToken === "string" && /^[a-fA-F0-9]{32}$/.test(steamToken)
      ? {sealedToken: sealTestPassword(slug, id, steamToken)} : {}),
    ...(slug === "valheim" || (Object.hasOwn(worldRooms, slug) && slug !== "rust")
      ? {sealedToken: sealTestPassword(slug, id)} : {}),
    ...(slug === "openrct2" ? {startingPark: "sv6."+park().toString("base64")} : {}),
  };
}

function check(slug, port, ctx) {
  const spec = profiles[slug];
  if (!ctx.customerOwned || !ctx.managed || ctx.identityProfile !== slug+"-unix-v1" || (ctx.testSpawn && !/^[a-f0-9]{24}$/.test(ctx.partyId || "")) ||
      ctx.mod || (spec.edition ? ctx.editionSlug!==spec.edition : ctx.editionSlug && !["base","official"].includes(ctx.editionSlug)) ||
      !Number.isInteger(port) || port<spec.port || port>spec.end || (port-spec.port)%spec.stride)
    throw Error("Isolated managed room required");
  const s = ctx.settings || {};
  const map = s.map ?? spec.maps[0];
  const maxPlayers = s.maxPlayers ?? s.sv_maxplayers ?? (spec.party ? Math.min(16, spec.cap) : spec.cap);
  if (!spec.maps.includes(map) || !Number.isInteger(maxPlayers) || maxPlayers<2 || maxPlayers>spec.cap || (spec.fixed && maxPlayers!==spec.cap))
    throw Error("Invalid managed map or player limit");
  const config = {name:String(ctx.name || "PlayBound").replace(/[^A-Za-z0-9 ._-]/g,"").trim().slice(0,30)||"PlayBound", map, maxPlayers};
  if (spec.game) {
    const limit = s.mp_timelimit ?? 0;
    if (!Number.isInteger(limit) || limit<0 || limit>600 || !/^[A-Za-z0-9_-]{24,64}$/.test(ctx.rconPassword || ""))
      throw Error("Missing console credential or invalid time limit");
    Object.assign(config, {mp_timelimit:limit, rconPassword:ctx.rconPassword});
  } else if (spec.console) {
    if (!/^[A-Za-z0-9_-]{24,64}$/.test(ctx.rconPassword || "")) throw Error("Missing console credential");
    config.rconPassword = ctx.rconPassword;
  } else if (slug==="openspades") {
    config.gameMode = s.gameMode ?? "ctf";
    if (!["ctf","tc"].includes(config.gameMode)) throw Error("Invalid OpenSpades mode");
  }
  if (["unreal-tournament","fistful-of-frags","tf2-classified"].includes(slug) && Number.isInteger(s.botFill)) {
    config.botFill = Math.max(0, Math.min(maxPlayers-1, s.botFill));
  }
  const rules=roomRules(slug,s);
  if(Object.keys(rules).length) config.rules=rules;
  return config;
}

export function managedRecipes(root) {
  return Object.fromEntries(managedGames.filter(slug => slug !== "sonic-robo-blast-2-kart").map(slug => {
    const spec = profiles[slug];
    return [slug, {
      portStart:spec.port, portEnd:spec.end + (spec.span ? spec.span-1 : slug==="valheim" ? 2 : spec.party ? spec.stride-1 : Number(slug==="unreal-tournament")),
      portSpan:spec.span || (slug==="valheim"?3:slug==="unreal-tournament"?2:spec.party?spec.stride:1), portStride:spec.stride, protocol:spec.protocol || "udp",
      binaries:[spec.binary.startsWith("/") ? spec.binary : path.join(root,slug,spec.binary)], startupReadyTimeoutMs:spec.span?360000:slug==="tf2-classified"?240000:slug==="valheim"?180000:90000,
      ...(spec.span ? {shutdownSignal:"SIGINT",shutdownSignalGraceMs:45000} : slug==="valheim" ? {shutdownSignal:"SIGINT",shutdownSignalGraceMs:30000} : {}),
      ...(["unfortunate-spacemen","rust","ark-survival-evolved"].includes(slug) ? {async waitReady(room, child, timeout, query) {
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
      ...(spec.console ? {rcon:"soldat"} : {}),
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

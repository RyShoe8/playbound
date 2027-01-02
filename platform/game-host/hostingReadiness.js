import { PARTY_RENTALS, isPartyRental } from "./partyRentals.js";
import { CUSTOMER_IDENTITY_GAMES } from "./customerIdentityProfiles.js";
import { installationKey } from "./installationTargets.js";
import { INSTALLATION_TARGETS } from "./installationTargets.js";

// Installation/update support is not proof of tenant isolation or content
// installation. Report these separately so the admin never conflates them.
const IDENTITY_PROFILES = Object.freeze(Object.fromEntries(
  [...CUSTOMER_IDENTITY_GAMES.map(game => [installationKey(game) || game, `${game}-unix-v1`]),
   ...["combined-arms","romanovs-vengeance","tiberian-dawn-hd","crystallized-nexus"].map(key=>[key,"openra-unix-v1"])],
));

// These installations exist, but cannot use the native x86_64 tenant boundary.
// Explain the specific missing boundary instead of suggesting a generic retry.
const PENDING_BOUNDARIES = Object.freeze({
  "minecraft-java": "Private staging verified 26.4.1 on Java 25, including a 26.4 world upgrade, native status, save, restore and rollback using the original backup. Earlier 26.4 tests covered separate room identities and ports, world recovery and agent restart. Customer hosting needs separate approval. EULA acceptance was for private staging only.",
  "7-days-to-die": "Private staging verified Navezgane startup, Steam registration, and world backup and restore. A managed room survived agent restart and stopped. The private game reported its player count before and after agent restart, and stale samples are rejected. Customer isolation remains unverified.",
  "project-zomboid": "Private staging verified world recovery offline and Steam-enabled startup, saving and clean shutdown. Two simultaneous private identities downloaded a Workshop item to separate caches, restored 29 world files each, and reopened with Steam enabled. A managed Steam room retained its process and returned a fresh native player count after agent restart. Customer provisioning and mod execution still need acceptance.",
  satisfactory: "A private operating-system identity claimed the server, authenticated and loaded, saved and reopened its factory at 4200 MiB. The same map load exhausted 2800 MiB. A managed room retained its process and port and returned an authenticated player count after agent restart. Customer provisioning remains pending.",
  rust: "Private staging verified Steam registration, startup and a native player-count query. A native world save and 20 restored files were verified by hash, and the server reopened the restored world. A managed room survived agent restart, answered a native player query and stopped. Customer isolation still requires acceptance.",
  valheim: "Private staging verified Steam registration and world backup and restore. The private room did not answer Steam queries after startup. Two simultaneous private staging identities independently restored their worlds and registered again. A managed room survived agent restart and stopped. A native connection summary reported the private player count after about ten minutes. Only samples from the past minute are accepted, and a later connection change invalidates them. Customer rooms use a pinned server and separate world passwords.",
  dayz: "Steam denied anonymous installation of tool 223350 on the staging node. A licensed server installation and verified private runtime are required.",
  "ark-survival-evolved": "Steam validated Linux server tool 376030. The Island passed the private admin startup and native player-query check with a 6400 MiB staging cap. It exceeded a 3900 MiB cap. A managed room passed startup, agent replacement and native occupancy checks at a 4850 MiB staging cap. The managed backup handler restored a copy of the generated TheIsland.ark byte for byte. Customer isolation and a client join still need verification.",
  palworld: "The official Linux server started in a private empty-world test. Its authenticated management API reported its version and player count and wrote a world save. A six-file backup restored byte for byte, reopened, saved again and shut down cleanly through the management API. Customer isolation and a client join still need verification. The managed room retained its process and authenticated player list after agent restart. Size production capacity against the published 16 GB requirement.",
  "aneurism-iv": "Private Steam supervisor and room-bound credentials installed. Registration and game joins have not been live-tested.",
});

// Passed protected-restore acceptance on the VPS on 2026-10-30 (staging fixture
// ffff…f1): isolated start, stop, world backup, restore with a pre-restore
// copy and baseline retained, restored data owned by the private UID, restart
// on the restored data, same-process agent-restart adoption, stop, cleanup.
// Evidence: native-identity-acceptance/<game>.json → protectedRestoreAcceptance.
// Not covered: in-game console/RCON driven as the private UID.
// Console control verified as the private UID, so the shared caveat does not apply.
const CONSOLE_VERIFIED = new Set(["rimworld-together"]);
const RESTORE_ACCEPTED = Object.freeze({
  "necesse": "",
  "morrowind": " The own-port UDP self-test firewall rule stays required.",
  "openhv": " Needs the 2 GiB allocation (4 GiB envelope, 12 GiB address space).",
  "openra": " Needs the 2 GiB allocation (4 GiB envelope, 12 GiB address space).",
  "earth-2140-trilogy": " Needs the 2 GiB allocation (4 GiB envelope, 12 GiB address space).",
  "space-station-14": " Accepted at a 4 GiB allocation.",
  "rimworld-together": " Live player counts and console commands go through the root RimWorld console relay (status and command only, bound to the running process identity); both answered as the private UID on 2026-10-31. The relay needs the agent deploy that carries rimworldControl.js.",
  "triplea": " Map installation is not covered.",
  "barotrauma": "",
  "veloren": "",
  "combined-arms": " Needs the 2 GiB allocation; verified running its own mod (ca).",
  "romanovs-vengeance": " Needs the 2 GiB allocation; verified running its own mod (rv).",
  "tiberian-dawn-hd": " Needs the 2 GiB allocation; verified running its own mod (cnc).",
  "crystallized-nexus": " Needs the 2 GiB allocation; verified running its own mod (cn).",
});

// Private masters do not have anonymous installation update handlers.
export const MANUAL_IDENTITY_MASTERS=Object.freeze(["renegade-x","firestorm","unfortunate-spacemen","arma-3","alien-swarm-reactive-drop","tf2-classified","ddnet","openrct2","ark-survival-ascended","enshrouded","arma-cold-war-assault-remastered","star-wars-jedi-knight-ii","openspades","unreal-tournament","sonic-robo-blast-2-kart",...Object.keys(PARTY_RENTALS)]);
export function hostingReadiness(key) {
  if (key === "monster-hunter-frontier") return {
    isolation:"operator_rollout", identityProfile:null, executableContentEnabled:false,
    reason:"Private Erupe and database containers. Requires a verified client and operator enrollment.",
    contentReason:"Only pinned quest data is supported."
  };
  if (["rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"].includes(key)) return {
    identityProfile:key+"-unix-v1", isolation:"operator_rollout",
    reason:"Requires a pinned Rogly package, dedicated memory and a private Unix identity. Customer gameplay has not been live-tested.",
    executableContentEnabled:false, contentReason:"Only reviewed server builds are allowed."
  };
  if (["ddnet","renegade-x","firestorm","unfortunate-spacemen","alien-swarm-reactive-drop","tf2-classified","openrct2","valheim", "sonic-robo-blast-2-kart", "openspades", "unreal-tournament", "fistful-of-frags", "no-more-room-in-hell"].includes(key) || isPartyRental(key)) return {
    identityProfile:key+"-unix-v1", isolation:"operator_rollout",
    reason:"Requires a pinned Rogly installation and per-room Unix identity. Customer gameplay has not been live-tested.",
    executableContentEnabled:false, contentReason:"Only operator-enrolled game files may execute."
  };
  if (key==="star-wars-jedi-knight-ii") return {
    identityProfile:key+"-unix-v1", isolation:"operator_rollout",
    reason:"Jedi Outcast and JK2MV use the shared pinned Rogly master. Private restart, RCON and public UDP status verified. Enroll each node with the read-only JK2 runtime. Customer gameplay has not been live-tested.",
    executableContentEnabled:false, contentReason:"Only the verified Outcast and JK2MV master is permitted."
  };
  if (key === "arma-3") return {
    identityProfile: "arma-3-unix-v1", isolation: "operator_rollout",
    reason: "Base server with a private Unix identity, signed addons and built-in missions. Offline configuration checks only. Live startup and recovery remain unverified.",
    executableContentEnabled: false, contentReason: "Custom Workshop content is disabled.",
  };
  if (key === "arma-cold-war-assault-remastered") return {
    identityProfile: `${key}-unix-v1`, isolation: "operator_rollout",
    reason: "Fresh private-UID provisioning, native query, same-process agent recovery, settings restart and stop passed for the base game and six approved packs. Requires the root-published licensed 3.05 bundle and explicit tier selection. Tested at 1 GiB RAM with a separate 4 GiB address-space floor. Engine/content updates require operator publication; world backups and in-game console controls are unsupported.",
    executableContentEnabled: false,
    contentReason: "Only reviewed checksum-pinned packs; arbitrary Workshop and executable uploads are unsupported.",
  };
  if (!Object.hasOwn(INSTALLATION_TARGETS,key)) throw new Error("Unknown hosting installation");
  const target=INSTALLATION_TARGETS[key];
  const profile=IDENTITY_PROFILES[key];
  let isolation=profile ? "operator_rollout" : "pending";
  let reason=profile
    ? "Identity handoff implemented. Each server still needs explicit offline enrollment; installation alone does not isolate it."
    : `${target.name}: customer UID, private data, network restrictions and management recovery still need implementation and acceptance.`;
  if (key==="supertuxkart") reason="Requires the root-promoted adapted engine and an allocated gameplay/discovery port pair. Query, restart adoption and rollback passed; each server still needs explicit offline enrollment.";
  if (key==="mindustry") reason="Identity handoff, native query and restart recovery passed. Requires explicit offline enrollment and a reviewed root JAR pin after updates; live console/control transport is not yet UID-aware.";
  if (key==="hurry-curry") reason="Requires offline enrollment, the root-promoted engine and pinned sealed YAML assets. Startup/restart/rollback passed; the isolated fixture stays unregistered. Public discovery and UID-aware controls remain pending.";
  if (key==="xonotic") reason="Requires offline enrollment, a root-promoted engine and immutable pinned 0.8.6 asset copy. Native player query, restart adoption and rollback passed. New isolated engine/assets require operator review after updates.";
  if (key==="red-eclipse") reason="The 2.0.0 engine and 5,726 reviewed assets are root-published read-only. A separate unprivileged UID started the namespace and native 0/5 query; the actual pinned archive passed staging and the retained binary passed rollback validation. Customer hosting still requires explicit offline enrollment and managed recovery acceptance. New engine/data releases require client compatibility and operator review.";
  if (key==="wolfenstein-enemy-territory") reason="Requires offline enrollment, root-promoted 2.85.0 engine/assets and the original short-ID save path. Native query, restart and rollback passed. Omni-bot and public listing remain disabled in the isolated profile pending separate acceptance.";
  if (key==="openmohaa") reason="Requires offline enrollment, a root-promoted dedicated engine, pinned base-game assets and the original eight-character save suffix. Native query, restart and rollback passed. New isolated engine/assets need operator review.";
  if (key==="terraria") reason="Requires offline enrollment and a root-published matching native loader, assembly and libraries. Private world creation/reload, connection-based occupancy, same-process recovery, scoped graceful stop and snapshot restore passed. Executable mods remain disabled.";
  if (key==="hypersomnia") reason="Requires offline enrollment and a root-promoted sealed headless AppImage. Bounded extraction, port fence, same-process recovery, stop and data rollback passed.";
  if (key==="warzone-2100") reason="Requires offline enrollment and root-promoted paired engine/assets. Typed autohost settings, connection-based occupancy, same-process agent recovery, stop and data rollback passed. Executable mod installation remains disabled.";
  if (key==="freeciv") reason="Requires offline enrollment and root-promoted paired engine/libraries/rulesets. Native query, same-process agent recovery, stop and data rollback passed. Executable ruleset/plugin installation remains disabled.";
  if (key==="freedoom") reason="Only the explicit Zandronum edition with the pinned Freedoom 2 IWAD is supported by this identity profile. Requires offline enrollment and a root-promoted engine/assets. Native query, restart and rollback passed; base/other Doom engines are excluded.";
  if (key==="factorio") reason="Requires offline enrollment and at least a 2 GiB memory allocation (1 GiB fails world generation under the address-space cap). Isolated start, protected backup/restore with a pre-restore copy, restart on the restored world, same-process agent recovery and stop passed on the VPS. An unprivileged staging engine answered the online player query and reopened a console-created save. The customer admin-panel console path still needs verification.";
  if (key==="unvanquished") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded (Unix stream sockets for its singleton and NaCl seqpacket pairs are admitted only inside it). Runs with -nocrashhandler and a 128 GiB address-space cap for the NaCl sandbox reservation; RAM stays capped by the cgroup. Isolated start, protected backup/restore with a pre-restore copy, restart on the restored data, same-process agent recovery and stop passed on the VPS (2026-10-30). In-game console control as the private UID is not yet verified."; }
  if (["openra","openhv","earth-2140-trilogy","combined-arms","romanovs-vengeance","tiberian-dawn-hd","crystallized-nexus"].includes(key)) { isolation="blocked"; reason="Local typed engine-family candidate implemented; private .NET/AppImage startup, recovery and protected restore acceptance are required before enrollment."; }
  if (["openra","openhv","earth-2140-trilogy"].includes(key)) { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS (4 GiB envelope, 12 GiB address space). Protected restore and customer control acceptance are still required before enrollment."; }
  if (key==="rimworld-together") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS with .NET GC limits. UID-aware controls, protected restore and customer control acceptance are still required before enrollment."; }
  if (key==="space-station-14") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS (4 GiB envelope, net.port cvar). Protected restore and customer control acceptance are still required before enrollment."; }
  if (key==="triplea") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS. Maps, protected restore and customer control acceptance are still required before enrollment."; }
  if (key==="necesse") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS. Fenced world restore and customer control acceptance are still required before enrollment."; }
  if (key==="veloren") { isolation="blocked"; reason="Local pinned native/assets candidate with private world settings and metrics port implemented; cold world startup, graceful stop, recovery and restore acceptance remain required."; }
  if (key==="barotrauma") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS (writable runtime overlay, .NET GC limits). Protected restore and customer control acceptance are still required before enrollment."; }
  if (key==="dont-starve-together") { isolation="blocked"; reason="Local pinned 64-bit native candidate with private cluster and fenced Steam ports implemented; startup, controls, recovery and restore acceptance remain required."; }
  if (key==="morrowind") { isolation="blocked"; reason="Isolated start, same-process agent restart, stop and migration rollback passed on the VPS (Lua libraries pinned, config path fixed, own-port UDP self-test allowed by a reviewed firewall rule). Fenced world restore and customer control acceptance are still required before enrollment."; }
  if (["team-fortress-2","counter-strike-2"].includes(key)) { isolation="blocked"; reason="Local native 64-bit Source candidate with pinned depots and private config/log overlays implemented; storage publication, startup, RCON, recovery and restore acceptance remain required."; }
  if (key==="team-fortress-2") { isolation="operator_rollout"; reason="Requires offline enrollment and the pinned 14 GiB depot bundle. Isolated start, A2S query, same-process agent restart, stop and migration rollback passed on the VPS (re-run 2026-10-30). TF2 keeps no world data, so there is nothing to back up or restore. RCON (status, sv_cheats) answered as the private UID through the agent (2026-10-30), about 14 seconds after the port first answers."; }
  if (key==="trackmania") { isolation="operator_rollout"; reason="Requires offline enrollment and a customer-supplied Nadeo dedicated-server account for each server. Isolated start with that account, map load, protected backup/restore with a pre-restore copy, restart on the restored data, same-process agent recovery and stop passed on the VPS (2026-10-30). XML-RPC control as the private UID is not yet verified."; }
  if (key==="unturned") { isolation="blocked"; reason="Local pinned Unity candidate with namespace-only private Servers binding and private GSLT implemented; startup, Unity data-path behavior, console, recovery and restore acceptance remain required."; }
  if (key==="bombsquad") { isolation="operator_rollout"; reason="Requires offline enrollment. Isolated start of the paired Python server manager and headless engine, query, same-process agent restart and stop passed on the VPS (2026-10-30); the earlier transport startup failure no longer reproduces. BombSquad keeps no world data, so there is nothing to back up or restore. In-game control as the private UID is not yet verified."; }
  if (Object.hasOwn(PENDING_BOUNDARIES,key)) reason=PENDING_BOUNDARIES[key];
  if (key==="aneurism-iv") isolation="operator_rollout";
  if (key==="counter-strike-source") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded (i386 socketcall is admitted only inside it). Isolated start, query, same-process agent restart and stop passed on the VPS with that profile (2026-10-30), and RCON (status, sv_cheats) answered as the private UID through the agent. CSS keeps no world data, so there is nothing to back up or restore."; }
  if (key==="deus-ex") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded; applies to the HX co-op server. Runs under Wine as the private UID with the guarded i386 filter and a private Wine prefix, from a sealed 295-file bundle; only the System ini/log files and the save and cache folders are private, and downloads and the master-server uplink stay off. Isolated start, query, same-process agent restart, stop and migration rollback passed on the VPS (2026-10-31). Saves are not yet covered by world-data backups, and in-game admin control as the private UID is not yet verified."; }
  if (key==="goldeneye-source") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded. Runs under Wine as the private UID with the guarded i386 filter, a private Wine prefix and a private Xvfb display, from a sealed 54,034-file bundle. Isolated start, query, same-process agent restart, stop and migration rollback passed on the VPS (2026-10-31), and RCON (status) answered as the private UID about 30 seconds after start; a fresh Wine prefix adds about 35 seconds to the first start. GoldenEye keeps no world data, so there is nothing to back up or restore."; }
  if (key==="open-fortress") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded (i386 socketcall is admitted only inside it). Isolated managed-room start, query, same-process agent restart and stop passed on the VPS with that profile (2026-10-30), and RCON (status, sv_cheats) answered as the private UID through the agent, about 28 seconds after the port first answers. Open Fortress keeps no world data, so there is nothing to back up or restore."; }
  if (key==="battlefield-1942-anthology") { isolation="operator_rollout"; reason="Requires offline enrollment with the per-UID AppArmor profile loaded (i386 socketcall is admitted only inside it). Isolated start with sealed stock settings, query, same-process agent restart and stop passed on the VPS with that profile (2026-10-30). Battlefield 1942 keeps no world data, so there is nothing to back up or restore. In-game remote console control as the private UID is not yet verified."; }
  let contentReason="Plugin and Workshop installation remains disabled until this game's tenant boundary and its content source/compatibility/rollback path pass acceptance.";
  if (key === "re-volt-rvgl") {
    isolation = "operator_rollout";
    reason = "Fresh private-UID provisioning, root-managed lobby start, live capture/navigation, same-process agent restart and stop passed on the VPS. Enrollment requires an explicit tier selection. A complete race remains unverified; RVGL has no world-data backup support or enforced lobby player cap.";
  }
  if (key === "core-keeper") {
    // PlayBound exposes no in-game console/RCON for Core Keeper: customers get
    // typed settings (ServerConfig.json) and start/stop/restart, all exercised
    // by the accepted run. The earlier "UID-aware controls" gate named
    // controls this game does not have.
    isolation = "operator_rollout";
    reason = "Requires offline enrollment with its per-UID AppArmor display policy loaded. Isolated root-managed start, native query, same-process agent-restart adoption, stop and saved-world restore passed on the VPS. Core Keeper has no in-game console controls; settings and lifecycle controls are what customers get.";
  }
  if (key==="luanti") contentReason="Executable mods remain disabled: the pinned LuaJIT engine predates GHSA-g596-mf82-w8c3's fix. Engine mitigation/upgrade and content acceptance are required.";
  if (Object.hasOwn(RESTORE_ACCEPTED,key)) {
    isolation = "operator_rollout";
    reason = "Requires offline enrollment. Isolated start, protected backup/restore with a pre-restore copy, restart on the restored data, same-process agent recovery and stop passed on the VPS (2026-10-30)." + (CONSOLE_VERIFIED.has(key) ? "" : " In-game console control as the private UID is not yet verified.") + RESTORE_ACCEPTED[key];
  }
  return {isolation,identityProfile:profile||null,reason,executableContentEnabled:false,contentReason};
}

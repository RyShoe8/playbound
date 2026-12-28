const fs = require("node:fs"),
  path = require("node:path");
const catalog = require("../services/selfHosted/games.json");
const forge = require("../../platform/game-host/forgeGames.json");
const policy = require("../../platform/game-host/network/room-ports.json");
const windows = new Map(require("../services/selfHosted/windowsNative.json")
  .filter(p => p.bundled && !p.requiresData).map(p => [p.slug,p]));
const ownerGames = {
  "team-fortress-2:open-fortress": ["Source SDK 2013 Dedicated Server (previous2021)",16,"openfortress"],
  "deus-ex-goty-edition:hx-coop": ["Deus Ex",8,"hx"],
  "medal-of-honor-allied-assault": ["OpenMoHAA",16,"mohaa"],
  trackmania: ["TrackmaniaServer",16,"trackmania"],
  "battlefield-1942-anthology": ["Battlefield 1942 Server",16,"bf42"],
  "re-volt-rvgl:rvgl-online": ["RVGL",16,"rvgl"],
  triplea: ["TripleA game-headless",16,"triplea"],
  "goldeneye-source": ["Source 2007 Dedicated Server",16,"ges"],
  "unreal-tournament": ["Unreal Tournament",16,"oldunreal"],
  "vintage-story": ["Vintage Story Windows server",16,"vintage"],
  "quake-ii-enhanced:original": ["Quake II",16],
  "star-wars-jedi-knight-ii": ["GameData",16],
  "soldier-of-fortune-platinum-edition": ["Soldier of Fortune",16],
  "soldier-of-fortune-platinum-edition:openmerc": ["Soldier of Fortune with openMERC",16,"openmerc"],
  "arma-cold-war-assault-remastered:fdfmod": ["Remastered with FDF Mod",16,"fdfmod"],
  "arma-cold-war-assault-remastered:csla-ii": ["Remastered with CSLA II",16,"csla"],
  "arma-cold-war-assault-remastered": ["Remastered",16],
};
const cwrImport = "Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.";
const cwrMods = {
  "arma-cold-war-assault-remastered:csla-ii": {id:"csla-2.2", folder:"@CSLA", package:"arma-cwr-csla", files:["Bin/config.bin","AddOns/BDM_Avignon.pbo"]},
  "arma-cold-war-assault-remastered:fdfmod": {id:"fdf-mod-1.3", folder:"finmod", package:"arma-cwr-fdf", files:["bin/config.cpp","addons/apcrus.pbo"]},
};
const ubuntuImports = {
  "arma-3": "Copy a clean Linux Arma 3 Dedicated Server (Steam tool 233780) to /opt/playbound-import/arma-3. Run Forge maintenance. Base game only, no Workshop mods.",
  "goldeneye-source": "Place GoldenEye_Source_v5.0.6_full_server_windows.7z in /opt/playbound-import and run Forge maintenance. The Windows Source 2007 SDK installs automatically.",
  "team-fortress-2:open-fortress": "Place the reviewed open_fortress.7z in /opt/playbound-import and run Forge maintenance. The previous2021 SDK installs automatically. The first start also needs space for the TF2 server.",
  "deus-ex-goty-edition:hx-coop": "Copy the original Deus Ex GOTY 1.112fm folder into /opt/playbound-import/Deus Ex, then run Forge maintenance. HX installs automatically.",
  "soldier-of-fortune-platinum-edition": "Copy the original 1.07f Soldier of Fortune Platinum folder, including SoF.exe and base, into /opt/playbound-import/sof, then run Forge maintenance.",
  "soldier-of-fortune-platinum-edition:openmerc": "Copy the original pak0.pak through pak3.pak and gs.pak from Soldier of Fortune Platinum into /opt/playbound-import/sof/base, then run Forge maintenance.",
  "arma-cold-war-assault-remastered": cwrImport,
  "arma-cold-war-assault-remastered:csla-ii": cwrImport,
  "arma-cold-war-assault-remastered:fdfmod": cwrImport,
  "medal-of-honor-allied-assault": "Copy the seven original Pak0.pk3 through Pak6.pk3 files from main into /opt/playbound-import/openmohaa/main, then run Forge maintenance.",
  "star-wars-jedi-knight-ii": "Copy assets0.pk3, assets1.pk3, assets2.pk3 and assets5.pk3 from GameData/base into /opt/playbound-import/jedi-outcast/base, then run Forge maintenance.",
  "quake-ii-enhanced:original": "Copy pak0.pak, pak1.pak and pak2.pak from the original release into /opt/playbound-import/quake2/baseq2, then run Forge maintenance.",
};
const optional = Object.fromEntries(Object.entries(forge).map(([key, spec]) => [
  key, {
    title: spec.title, recipe: spec.recipe, access: policy[spec.recipe].public, port: spec.port, span: spec.span, maps: [], rooms: 1,
    lobby: true, mode: "Private dedicated server", managed: true,
    ...(["bombsquad","wolfenstein-enemy-territory","freedoom:zandronum"].includes(key) ? {ubuntuBundle:true} : {}),
    ...(key==="star-wars-jedi-knight-ii" ? {maps:["ffa_bespin"]} : {}),
    ...(key==="medal-of-honor-allied-assault" ? {maps:["dm/mohdm1"]} : {}),
    ...(key==="soldier-of-fortune-platinum-edition:openmerc" ? {maps:["dm/nycdm1"], min:2} : {}),
    ...(["deus-ex-goty-edition:hx-coop","soldier-of-fortune-platinum-edition"].includes(key) ? {wine32:true, slow:true, min:2} : {}),
    ...(key==="battlefield-1942-anthology" ? {ubuntuBundle:true, maps:["berlin"], min:2} : {}),
    ...(key==="unreal-tournament" ? {ubuntuBundle:true, maps:["DM-Deck16]["], min:2} : {}),
    ...(["vintage-story","re-volt-rvgl:rvgl-online","trackmania","triplea"].includes(key) ? {ubuntuBundle:true, slow:true} : {}),
    ...(["triplea","trackmania","arma-3","goldeneye-source","team-fortress-2:open-fortress"].includes(key) ? {customRuntime:true, slow:true} : {}),
    ...(key==="goldeneye-source" ? {wine32:true} : {}),
    ...(key==="trackmania" ? {mode:"LAN · 25 training tracks"} : {}),
    ...(key==="triplea" ? {mode:"Public TripleA lobby"} : {}),
    ...(cwrMods[key] ? {cwrMod:cwrMods[key]} : {}),
    ...(ubuntuImports[key] ? {ubuntuBundle:true, requiresData:true, max:spec.max ?? 16, ubuntuImport:ubuntuImports[key]} : {}),
    ...(spec.previousMax ? {previousMax:spec.previousMax} : {}),
    ...(ownerGames[key] ? {windowsPrepared:true, ownerFolder:ownerGames[key][0], max:ownerGames[key][1], ownerSource:ownerGames[key][2] ?? "gog"} : {}),
    ...(windows.has(key) ? {windows:true, windowsMaps:windows.get(key).maps ?? [], min:2, max:key==="bombsquad"?8:16} : {}),
    ...(spec.protocol === "udp" ? {} : { [spec.protocol]: true }),
  },
]));
const optionalPath = path.join(__dirname, "../services/selfHosted/forgeGames.json");
const optionalJSON = JSON.stringify(optional, null, 2) + "\n";
if (require.main === module) fs.writeFileSync(optionalPath, optionalJSON);
// Protocol IDs are persisted on paired machines. Map only reviewed matches
// to the corresponding game page, party invitation and planner option.
const editions = {
  "deus-ex-goty-edition:hx-coop": "playbound-hx-coop",
  "morrowind": "tes3mp",
  "medal-of-honor-allied-assault": "openmohaa",
};
const bindings = Object.fromEntries(Object.entries(editions).map(([id,edition]) => {
  const key = id.split(":")[0] + ":" + edition;
  if (!(Object.hasOwn(catalog,id) || Object.hasOwn(optional,id)) ||
      Object.hasOwn(catalog,key) || Object.hasOwn(optional,key)) throw Error("Ambiguous machine edition " + key);
  return [key, id];
}));
const { valid, release } = require("../services/selfHosted/forge");
const imports = valid(release) && require("../services/selfHosted/forgeCatalog").matchesCatalog(release)
  ? release.ownerProfiles ?? [] : [];
const js =
  "// Generated by launcher/scripts/sync-host-games.cjs from the agent catalog.\nexport const hostGames = " +
  JSON.stringify(catalog, null, 2) +
  ";\nexport const forgeGames = " + JSON.stringify(optional, null, 2) +
  ";\nexport const machineGames = { ...hostGames, ...forgeGames };\n" +
  "export const windowsImports = new Set(" + JSON.stringify(imports) + ");\n" +
  "const bindings = " + JSON.stringify(bindings, null, 2) + ";\n" +
  "export function machineId(key) { return Object.hasOwn(bindings, key) ? bindings[key] : key; }\n" +
  "export function catalogId(id) { return Object.keys(bindings).find(key => bindings[key] === id) ?? id; }\n";
const outputs = [
  "../renderer/views/hostGames.js",
  "../../platform/src/lib/dedicatedHosting/hostGames.js",
].map((f) => path.join(__dirname, f));
if (require.main === module)
  for (const file of outputs) fs.writeFileSync(file, js);
const embedded = "GAMES = json.loads('''" + JSON.stringify({...catalog,...Object.fromEntries(Object.entries(optional).filter(([,v])=>v.ubuntuBundle))}) + "''')";
const agents = ["agent.py", "connector.py"].map((f) =>
  path.join(__dirname, "../services/selfHosted", f),
);
if (require.main === module)
  for (const file of agents)
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replace(/^GAMES = .*$/m, embedded),
    );
const connector = agents[1];
const forgeEmbedded = "FORGE = json.loads('''" + JSON.stringify(optional) + "''')";
if (require.main === module)
  fs.writeFileSync(connector, fs.readFileSync(connector, "utf8").replace(/^FORGE = .*$/m, forgeEmbedded));
// Reuse the same unprivileged SDK/mod assembly and archive checks on Forge and Arena.
if (require.main === module) {
  const installer = path.join(__dirname, "../services/selfHosted/extra-games.sh");
  let text = fs.readFileSync(installer, "utf8").replaceAll("\r", "");
  for (const [tag, script] of [["OF","openFortressPackage.py"],["GE","goldenEyePackage.py"]]) {
    const delimiter = "PB_ASSEMBLE_" + tag;
    const from = text.indexOf("<<'" + delimiter + "'");
    const start = text.indexOf("\n", from) + 1;
    const end = text.indexOf(delimiter + "\n", start);
    if (from < 0 || end < start) throw Error("Missing assembly section for " + script);
    const code = fs.readFileSync(path.join(__dirname,"../../platform/game-host",script),"utf8").replaceAll("\r", "").trimEnd();
    text = text.slice(0, start) + code + "\n" + text.slice(end);
  }
  fs.writeFileSync(installer, text);
}
module.exports = { js, outputs, embedded, agents, forgeEmbedded, optionalPath, optionalJSON };

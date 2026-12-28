/** MechWarrior: Living Legends rooms for parties and community servers. Rentals need an isolated runtime and are refused. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BOOTSTRAP = fileURLToPath(new URL("./mwllRoom.py", import.meta.url));
const PORT_START = 28560, PORT_END = 28569, CAP = 32;

/** The maps that ship with 0.20.2. The prefix names the rules a map is played with. */
export const MWLL_MAPS = Object.freeze([
  "TC_Marshes", "TC_Altay", "TC_Bogs", "TC_Canyons", "TC_DeathValley", "TC_Dune", "TC_Dustbowl", "TC_Enkeladus", "TC_Forsaken",
  "TC_Frostbite", "TC_Harvest", "TC_Inferno", "TC_IvoryTower", "TC_Kagoshima", "TC_Mirage", "TC_Oasis", "TC_Outskirts",
  "TC_Palisades", "TC_Sandblasted", "TC_Scorched", "TC_StoneRose", "TC_Taiga", "TC_ThunderRift", "TC_Tukayyid",
  "TC_ValleyForge", "TC_Wildlands",
  "TSA_ClearCut", "TSA_Extremity", "TSA_Frostbite", "TSA_Marshes", "TSA_Mirage", "TSA_Palisades", "TSA_Sandblasted", "TSA_ThunderRift",
  "SA_Gladiator", "SA_Glory", "SA_HelsGate", "SA_Jungle", "SA_Vista",
]);

export const MWLL_DEFAULT_SETTINGS = Object.freeze({ map: MWLL_MAPS[0], maxPlayers: 16 });

/** Exact values the bootstrap accepts. */
export function mwllConfig(ctx) {
  const settings = ctx.settings || {};
  const players = Number(settings.maxPlayers ?? MWLL_DEFAULT_SETTINGS.maxPlayers);
  return {
    name: String(ctx.name || "PlayBound").replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 30) || "PlayBound",
    map: MWLL_MAPS.includes(settings.map) ? settings.map : MWLL_DEFAULT_SETTINGS.map,
    maxPlayers: Number.isInteger(players) ? Math.max(2, Math.min(CAP, players)) : MWLL_DEFAULT_SETTINGS.maxPlayers,
  };
}

export function mwllRecipe({ root, home, bootstrap = BOOTSTRAP }) {
  const engine = path.join(root, "mechwarrior-living-legends");
  const binary = path.join(engine, "Bin64/CrysisWarsDedicatedServer.exe");
  // A Wine prefix is large and slow to make, so rooms own a folder per port.
  // Port leases stop two rooms from sharing one.
  const folder = port => path.join(home, "mwll-servers", `room-${port}`);
  const shared = ctx => {
    if (ctx?.customerOwned || ctx?.identityProfile) throw Error("Isolated MechWarrior room required");
  };
  return {
    portStart: PORT_START, portEnd: PORT_END, portSpan: 1, portStride: 1, protocol: "udp",
    binaries: [binary],
    resolveBinary: ([file]) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? "/usr/bin/python3" : null,
    prepareSpawn: async (port, ctx) => {
      shared(ctx);
      fs.mkdirSync(folder(port), { recursive: true, mode: 0o700 });
    },
    cwd: port => folder(port),
    args: (port, ctx) => {
      shared(ctx);
      return ["-I", bootstrap, engine, path.join(folder(port), "runtime"), String(port), JSON.stringify(mwllConfig(ctx))];
    },
    // The first room on a port also creates its Wine prefix.
    startupReadyTimeoutMs: 180_000,
    async waitReady(room, child, timeout, query) {
      const deadline = Date.now() + timeout;
      while (child.exitCode == null && !child.signalCode && Date.now() < deadline) {
        const reply = await query(room);
        if (child.exitCode != null || child.signalCode) return false;
        if (reply && reply.maxPlayers === mwllConfig(room).maxPlayers) return true;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      return false;
    },
    readinessRequirement: "answer the player count query with the configured slot limit",
    // Wine closes all its helpers on SIGINT. SIGTERM leaves some behind.
    shutdownSignal: "SIGINT", shutdownSignalGraceMs: 10_000,
  };
}

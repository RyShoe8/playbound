// Only assigned on creation. Existing worlds keep their recorded runtime.
export const privateRuntimes = {
  "renegade-x:base": "renegade-x",
  "firestorm:base": "firestorm",
  "unfortunate-spacemen:base": "unfortunate-spacemen",
  "aneurism-iv:base": "aneurism-iv",
  "rust:base": "rust",
  "7-days-to-die:base": "7-days-to-die",
  "project-zomboid:base": "project-zomboid",
  "satisfactory:base": "satisfactory",
  "palworld:base": "palworld",
  "ark-survival-evolved:base": "ark-survival-evolved",
  "ark-survival-ascended:base": "ark-survival-ascended",
  "enshrouded:base": "enshrouded",
  "valheim:base": "valheim",
  "hypersomnia:base": "hypersomnia",
  "unvanquished:base": "unvanquished",
  "red-eclipse:base": "red-eclipse",
  "sonic-robo-blast-2-kart:base": "sonic-robo-blast-2-kart",
  "triplea:base": "triplea",
  "veloren:base": "veloren",
  "dont-starve-together:base": "dont-starve-together",
  "unturned:base": "unturned",
  "core-keeper:base": "core-keeper",
  "team-fortress-2:open-fortress": "open-fortress",
  "factorio:base": "factorio",
  "terraria:base": "terraria",
  "xonotic:base": "xonotic",
  "team-fortress-2:base": "team-fortress-2",
  "counter-strike-2:base": "counter-strike-2",
  "barotrauma:base": "barotrauma",
  "necesse:base": "necesse",
  "space-station-14:base": "space-station-14",
  "rimworld:rimworld-together": "rimworld-together",
  "pirates-vikings-and-knights-ii:base": "pirates-vikings-and-knights-ii",
  "pre-fortress-2:base": "pre-fortress-2",
  "dystopia:base": "dystopia",
  "soldat:base": "soldat",
  "cs2d:base": "cs2d",
  "cube-2-sauerbraten:base": "cube-2-sauerbraten",
  "srb2:base": "srb2",
  "dr-robotniks-ring-racers:base": "dr-robotniks-ring-racers",
  "nazi-zombies-portable:base": "nazi-zombies-portable",
} as const;

export type PrivateGame = (typeof privateRuntimes)[keyof typeof privateRuntimes];
export function privateRuntimeFor(key: string): PrivateGame | undefined {
  return Object.hasOwn(privateRuntimes, key) ? privateRuntimes[key as keyof typeof privateRuntimes] : undefined;
}

// Dedicated one-room workers are an operator opt-in per runtime. Existing rentals
// and games outside this list keep the normal private runtime and slot policy.
const workerGames = new Set(["rust","valheim","7-days-to-die","ark-survival-evolved",
  "satisfactory","palworld","enshrouded","project-zomboid","minecraft-java","minecraft-bedrock"]);
export function workerRuntimeFor(key: string, configured = process.env.PLAYBOUND_PRIVATE_WORKER_GAMES) {
  if (!configured) return null;
  const runtime = key === "minecraft:java" ? "minecraft-java" : key === "minecraft:bedrock" ? "minecraft-bedrock" : privateRuntimeFor(key);
  return runtime && workerGames.has(runtime) && configured.split(",").some(v => v.trim() === runtime) ? runtime : null;
}

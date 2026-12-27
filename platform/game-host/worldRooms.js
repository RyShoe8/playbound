import { readFileSync } from "node:fs";

export const worldRooms = Object.freeze({
  "rust": {"port":32950,"end":32965,"stride":3,"cap":12,"engine":"RustDedicated","home":"rust-servers","memoryMiB":6144},
  "7-days-to-die": {"port":32500,"end":32516,"stride":4,"cap":8,"engine":"7DaysToDieServer.x86_64","home":"seven-days-servers","memoryMiB":6144},
  "project-zomboid": {"port":32801,"end":32819,"stride":2,"cap":8,"engine":"jre64/bin/java","home":"zomboid-servers","memoryMiB":4096},
  "satisfactory": {"port":32777,"end":32795,"stride":2,"cap":8,"engine":"Engine/Binaries/Linux/FactoryServer-Linux-Shipping","home":"satisfactory-servers","memoryMiB":5120},
  "palworld": {"port":33010,"end":33025,"stride":3,"cap":8,"engine":"Pal/Binaries/Linux/PalServer-Linux-Shipping","home":"palworld-servers","memoryMiB":8192},
  "ark-survival-evolved": {"port":32970,"end":32988,"stride":3,"cap":8,"engine":"ShooterGame/Binaries/Linux/ShooterGameServer","home":"ark-evolved-servers","memoryMiB":8192},
  "ark-survival-ascended": {"port":33100,"end":33115,"stride":3,"cap":8,"engine":"ShooterGame/Binaries/Win64/ArkAscendedServer.exe","home":"ark-ascended-servers","memoryMiB":12288},
  "enshrouded": {"port":33130,"end":33144,"stride":2,"cap":8,"engine":"enshrouded_server.exe","home":"enshrouded-servers","memoryMiB":8192},
});

// Shared by the agent and admin preflight. Keep 1 GiB free for host services.
export function worldMinimumMiB(game) {
  return Object.hasOwn(worldRooms, game) ? worldRooms[game].memoryMiB + 1024 : 0;
}

export function worldMemoryError(game, rooms, reserved, meminfo = () => readFileSync("/proc/meminfo","utf8")) {
  if (!Object.hasOwn(worldRooms,game)) return null;
  let available;
  try { available = Number(/^MemAvailable:\s+(\d+) kB/m.exec(meminfo())?.[1]) / 1024; }
  catch { return "Unable to verify available world memory"; }
  // Reserve a full envelope for rooms still loading.
  for (const room of rooms) {
    if (Object.hasOwn(worldRooms,room.gameSlug)) reserved += worldRooms[room.gameSlug].memoryMiB;
  }
  if (!(available >= worldMinimumMiB(game) + reserved)) return "Insufficient available memory for this world on this host";
  return null;
}

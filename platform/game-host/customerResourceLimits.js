import { worldRooms } from "./worldRooms.js";
import { supportsCustomerIdentity } from "./customerIdentityProfiles.js";

/** Wire units are integers; no caller selects cgroup properties or task/swap policy. */
export function customerResourceLimits(game, input) {
  if (!supportsCustomerIdentity(game)) throw new Error("Unsupported resource profile");
  if (game === "renegade-x" || game === "firestorm" || Object.hasOwn(worldRooms, game)) {
    const memoryMiB = game === "renegade-x" ? 8192 : game === "firestorm" ? 6144 : worldRooms[game].memoryMiB;
    if (input !== undefined && (input?.cpuMillis !== 2000 || input?.memoryMiB !== memoryMiB || Object.keys(input).length !== 2))
      throw Error("Invalid dedicated world allocation");
    return { cpuMillis: 2000, memoryMiB };
  }
  if (input === undefined && ["valheim","arma-3"].includes(game)) return { cpuMillis: 2000, memoryMiB: 4096 };
  // Wine initializes the Spacemen server above 1 GiB. Use its existing
  // per-room maximum from customer-resources.py when no plan is specified.
  if (input === undefined && game === "unfortunate-spacemen") return { cpuMillis: 1000, memoryMiB: 3072 };
  // Match the private CS2 runtime envelope in customer-resources.py.
  if (input === undefined && game === "counter-strike-2") return { cpuMillis: 2000, memoryMiB: 3072 };
  // An empty Unturned server on Germany, its largest map, peaks above 1.5 GiB.
  if (input === undefined && game === "unturned") return { cpuMillis: 1000, memoryMiB: 3072 };
  if (input === undefined) return { cpuMillis: ["luanti","0-ad"].includes(game) ? 2000 : 1000, memoryMiB: ["space-station-14","openra","openhv","earth-2140-trilogy"].includes(game) ? 4096 : ["luanti","0-ad","core-keeper","factorio","barotrauma","rimworld-together"].includes(game) ? 2048 : 1024 };
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !["cpuMillis", "memoryMiB"].includes(key)) ||
      !Number.isInteger(input.cpuMillis) || input.cpuMillis < 250 || input.cpuMillis > 6000 ||
      !Number.isInteger(input.memoryMiB) || input.memoryMiB < 256 || input.memoryMiB > 8192) throw new Error("Customer allocation must be 0.25–6 CPU cores and 256–8192 MiB RAM");
  return { cpuMillis: input.cpuMillis, memoryMiB: input.memoryMiB };
}

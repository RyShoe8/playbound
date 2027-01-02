import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import { getTier } from "./tier";
import { unitEnvelope } from "./resourceEnvelope";
import type { CustomerResourceLimits } from "@/lib/gameHost/client";

const SCOPED_RECIPES = new Set(["renegade-x","firestorm","unfortunate-spacemen","arma-3","tf2-classified","alien-swarm-reactive-drop","ddnet","openrct2","aneurism-iv", "openspades", "unreal-tournament", "fistful-of-frags", "no-more-room-in-hell", "unturned", "star-wars-jedi-knight-ii", "teeworlds", "bzflag", "hedgewars", "openttd", "luanti", "re-volt-rvgl", "arma-cold-war-assault-remastered",
  "pirates-vikings-and-knights-ii", "pre-fortress-2", "dystopia", "soldat", "cs2d", "cube-2-sauerbraten", "srb2", "dr-robotniks-ring-racers", "nazi-zombies-portable"]);

/** Use the same plan envelope inventory reserves, never customer-editable settings. */
export async function customerRuntimeAllocation(server: { dedicatedSubscriptionId?: unknown; allocatedSlots: number }, recipe: string): Promise<CustomerResourceLimits | undefined> {
  if (!SCOPED_RECIPES.has(recipe)) return undefined;
  const sub = await DedicatedSubscription.findById(server.dedicatedSubscriptionId).select("tier").lean();
  if (!sub) throw new Error("Subscription not found for resource allocation");
  const tier = await getTier(sub.tier);
  if (!Number.isInteger(server.allocatedSlots) || server.allocatedSlots <= 0 || !Number.isFinite(tier.resourceClass.slotsPerUnit) || tier.resourceClass.slotsPerUnit <= 0) throw new Error("Invalid server resource allocation");
  const envelope = unitEnvelope(tier, tier.resourceClass.key?.startsWith('rooms_')?tier.resourceClass.slotsPerUnit:server.allocatedSlots);
  const cpuMillis = Math.ceil(envelope.cpuCores * 1000);
  const memoryMiB = Math.ceil(envelope.ramBytes / 1024 ** 2);
  if (!Number.isInteger(cpuMillis) || cpuMillis < 250 || cpuMillis > 6000 || !Number.isInteger(memoryMiB) || memoryMiB < 256 || memoryMiB > 8192) throw new Error("Server allocation exceeds supported limits: 0.25–6 CPU cores and 256–8192 MiB RAM");
  if (recipe === "renegade-x") {
    if (tier.resourceClass.key !== "rooms_extreme" || cpuMillis < 2000 || memoryMiB < 8192) throw new Error("Renegade X needs an Extreme room with 2 CPU cores and 8192 MiB");
    return { cpuMillis: 2000, memoryMiB: 8192 };
  }
  if (recipe === "firestorm") {
    if (tier.resourceClass.key !== "rooms_extreme" || cpuMillis < 2000 || memoryMiB < 6144) throw new Error("Firestorm needs an Extreme room with 2 CPU cores and 6144 MiB");
    return { cpuMillis: 2000, memoryMiB: 6144 };
  }
  if (recipe === "arma-3") {
    if (cpuMillis < 2000 || memoryMiB < 4096) throw new Error("Arma 3 needs 2 CPU cores and 4096 MiB per room");
    return { cpuMillis: 2000, memoryMiB: 4096 };
  }
  return { cpuMillis, memoryMiB };
}

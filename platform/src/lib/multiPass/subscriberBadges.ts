import DedicatedSubscription from "@/lib/models/DedicatedSubscription";
import { subscriptionUsable } from "@/lib/entitlements/subscriber";
import { Accounts, machineAccessFilter } from "@/lib/selfHosted/registry";
import { seatMap } from "./store";

export type SubscriberProduct = "multiPass" | "arena" | "forge" | "orbit";

// Look up owners in batches. Delegated hosting admins do not own a subscription.
// Return only product names to clients, never user IDs or billing information.
export async function subscriberBadges(users: { _id: unknown; usernameNormalized: string }[]) {
  const ids = users.map(user => String(user._id));
  if (!ids.length) return [];
  const [passes, arena, machines] = await Promise.all([
    seatMap(ids),
    DedicatedSubscription.find({ userId: { $in: ids }, status: { $in: ["active", "past_due"] } })
      .select("userId status graceUntil").lean(),
    Accounts.find({ owner: { $in: ids }, ...machineAccessFilter() })
      .select("owner licenseProduct machines.cloud").lean(),
  ]);
  const owners = new Set(arena.filter(row => subscriptionUsable(row)).map(row => String(row.userId)));
  const licenses = new Map(machines.map(row => {
    // Only infer an old license if the connected machines identify one product.
    const kinds = new Set((row.machines ?? []).map(m => m.cloud ? "orbit" as const : "forge" as const));
    return [row.owner, row.licenseProduct ?? (kinds.size === 1 ? [...kinds][0] : undefined)];
  }));
  return users.flatMap(user => {
    const id = String(user._id);
    const products: SubscriberProduct[] = [];
    if (passes.get(id)) products.push("multiPass");
    if (owners.has(id)) products.push("arena");
    const license = licenses.get(id);
    if (license === "orbit" || license === "forge") products.push(license);
    return products.length ? [{ name: user.usernameNormalized, products }] : [];
  });
}

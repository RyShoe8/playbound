import type { ReactNode } from "react";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { membership } from "@/lib/multiPass/store";

// Keep the ad provider's script inside this server boundary, alongside the slot.
export async function AdPlacement({ children }: { children: ReactNode }) {
  try {
    const user = await getFriendsUserId();
    if (!user) return children;
    return (await membership(user)).adFree ? null : children;
  } catch {
    return null;
  }
}

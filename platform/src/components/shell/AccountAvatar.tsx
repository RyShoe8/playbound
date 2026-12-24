"use client";

import { useState } from "react";
import type { Session } from "next-auth";
import { avatarUrl } from "@/lib/avatarUrl";

export function accountName(user?: Session["user"] | null) {
  return user?.username || user?.name || "Your account";
}

/** The signed-in person's picture, or their initials when there is none. */
export function AccountAvatar({ user }: { user?: Session["user"] | null }) {
  const [missing, setMissing] = useState<string | null>(null);
  const name = accountName(user);
  const picture = user && avatarUrl(user.image, user.id);
  if (!picture || picture === missing) return <>{name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={picture} onError={() => setMissing(picture)} className="size-full rounded-full object-cover" alt={`Profile picture of ${name}`} />;
}

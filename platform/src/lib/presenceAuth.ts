import { getServerSession } from "next-auth/next";
import { unstable_rethrow } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";

import { canAccessTesting } from "@/lib/requestIncludesTesting";

/** Session user or launcher-linked account for presence write APIs. */
export async function getPresenceUserId(req?: Request): Promise<string | null> {
  return (await getPresenceViewer(req))?.id ?? null;
}

// Keep permissions tied to the same identity as the check-in.
export async function getPresenceViewer(req?: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.id) return { id: session.user.id, adminSession: session.user.role === "admin", includeTesting: canAccessTesting(session.user) };
  } catch (err) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(err);
    /* ignore */
  }

  if (req) {
    try {
      const user = await userFromLauncherBearer(req);
      if (user?._id) return { id: String(user._id), includeTesting: canAccessTesting(user) };
    } catch {
      /* ignore */
    }
  }

  return null;
}

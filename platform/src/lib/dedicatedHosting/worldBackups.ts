/**
 * World-data restore points for a paid server (saved games, player data), kept
 * on the game host beside the server. The Backups tab's other restore points
 * only hold PlayBound's configuration for the server (see backups.ts).
 *
 * Only games whose data lives in one folder per customer server are listed;
 * each is recorded in game-host/dedicatedDataBackups.js, and a test keeps the
 * two lists identical.
 */
import CommunityServerProfile from "@/lib/models/CommunityServerProfile";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import CommunityServer from "@/lib/models/CommunityServer";
import { stopManagedHostRoom, worldBackupOnHost, type WorldBackupInfo } from "@/lib/gameHost/client";
import { launchRoom } from "./servers";
import { authorizeServer, recordActivity, type Fail } from "./access";
import { retentionFor } from "./backups";

import {hasWorldBackups} from "./worldSupport";
export {WORLD_BACKUP_GAMES,hasWorldBackups,hasWorldFileBrowser} from "./worldSupport";

async function recipeFor(server: { profileKey: string; gameSlug: string; editionSlug?: string | null }): Promise<string> {
  const profile = await CommunityServerProfile.findOne({ key: server.profileKey }).select({ recipeSlug: 1 }).lean();
  return profileRecipeSlug({ gameSlug: server.gameSlug, editionSlug: server.editionSlug, recipeSlug: profile?.recipeSlug });
}

/** A server that is running, starting, or wanted running must not have its world swapped underneath it. */
export function isStoppedForRestore(server: { desiredState?: string | null; runtimeState?: string | null; slotsHeld?: unknown }): boolean {
  return server.desiredState !== "running" && !["running", "pending"].includes(String(server.runtimeState || "")) && !server.slotsHeld;
}

// The host also requires an offline snapshot for isolated customer runtimes.
export function backupRequiresStop(recipe: string, privateRuntime?: string | null): boolean {
  return Boolean(privateRuntime) || ["aneurism-iv", "rust", "palworld", "enshrouded", "factorio"].includes(recipe);
}

export async function listWorldData(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:view");
  if ("error" in auth) return auth;
  const recipe = await recipeFor(auth.server);
  if (!hasWorldBackups(recipe)) return { supported: false as const, backups: [] as WorldBackupInfo[], retention: 0, status: 200 as const };
  const retention = await retentionFor(auth.server);
  const result = await worldBackupOnHost(serverId, { action: "list", gameSlug: recipe });
  // A host that cannot answer is reported, not shown as "no backups".
  if (!result.ok) return { error: result.error, status: 503 } satisfies Fail;
  return { supported: true as const, requiresStop: backupRequiresStop(recipe, auth.server.privateRuntime), backups: result.backups || [], retention, status: 200 as const };
}

export async function createWorldDataBackup(userId: string, serverId: string) {
  const auth = await authorizeServer(userId, serverId, "server:create_backup");
  if ("error" in auth) return auth;
  const recipe = await recipeFor(auth.server);
  if (!hasWorldBackups(recipe)) return { error: "This game has no world data to back up.", status: 400 } satisfies Fail;
  if (backupRequiresStop(recipe, auth.server.privateRuntime) && !isStoppedForRestore(auth.server)) {
    return { error: "Stop the server before creating a world backup.", status: 409 } satisfies Fail;
  }
  const result = await worldBackupOnHost(serverId, { action: "create", gameSlug: recipe, retention: Math.max(1, await retentionFor(auth.server)) });
  if (!result.ok) return { error: result.error, status: 409 } satisfies Fail;
  await recordActivity(serverId, { id: userId }, "world_backup_created");
  return { ok: true as const, backup: result.backup, status: 200 as const };
}

/**
 * A backup nobody is watching. When the world can only be copied while the game
 * is off, the server is stopped, copied and started again; it starts again
 * whether or not the copy worked. Callers check first that nobody is playing.
 */
export async function backUpWorldNow(serverId: string): Promise<{ ok: true } | { ok: false; reason: string; unsupported?: true }> {
  const server = await CommunityServer.findOne({ _id: serverId, ownerType: "user" });
  if (!server) return { ok: false, reason: "The server no longer exists." };
  const recipe = await recipeFor(server);
  if (!hasWorldBackups(recipe)) return { ok: false, reason: "This game has no world data to back up.", unsupported: true };
  const listed = await worldBackupOnHost(serverId, { action: "list", gameSlug: recipe });
  if (!listed.ok) return { ok: false, reason: listed.error };
  // Older agents count every backup together and would push out the owner's own.
  if (!listed.automatic) return { ok: false, reason: "Waiting for the game host's next update.", unsupported: true };
  const retention = Math.max(1, await retentionFor(server));
  const interrupt = server.desiredState === "running" && backupRequiresStop(recipe, server.privateRuntime);
  if (interrupt) {
    const stopped = await stopManagedHostRoom(serverId);
    if (!stopped.ok) return { ok: false, reason: `The server didn't stop for its backup (${stopped.error}).` };
  }
  let saved: Awaited<ReturnType<typeof worldBackupOnHost>>;
  try {
    saved = await worldBackupOnHost(serverId, { action: "create", gameSlug: recipe, retention, kind: "automatic" });
  } finally {
    // The owner may have stopped it meanwhile. Otherwise it stays wanted online, so reconcile retries a failed start.
    const current = interrupt ? await CommunityServer.findOne({ _id: serverId, ownerType: "user" }) : null;
    if (current?.desiredState === "running") {
      const result = await launchRoom(current);
      await CommunityServer.updateOne({ _id: serverId, desiredState: "running" }, { $set: {
        runtimeState: result.status === "failed" ? "failed" : result.status === "running" ? "running" : "pending",
        host: null, port: null, steamServerId: null, playerCount: null, decisionReason: "WORLD_BACKUP",
      } });
    }
  }
  return saved.ok ? { ok: true } : { ok: false, reason: saved.error };
}

export async function restoreWorldDataBackup(userId: string, serverId: string, backupId: string) {
  const auth = await authorizeServer(userId, serverId, "server:restore_backup");
  if ("error" in auth) return auth;
  const recipe = await recipeFor(auth.server);
  if (!hasWorldBackups(recipe)) return { error: "This game has no world data to restore.", status: 400 } satisfies Fail;
  if (!/^[0-9a-f-]{36}$/i.test(backupId)) return { error: "No such world backup.", status: 404 } satisfies Fail;
  if (!isStoppedForRestore(auth.server)) return { error: "Stop the server before restoring its world data.", status: 409 } satisfies Fail;
  const result = await worldBackupOnHost(serverId, { action: "restore", gameSlug: recipe, backupId, retention: Math.max(1, await retentionFor(auth.server)) });
  if (!result.ok) return { error: result.error, status: 409 } satisfies Fail;
  await recordActivity(serverId, { id: userId }, "world_backup_restored");
  return { ok: true as const, status: 200 as const };
}

import mongoose from "mongoose";
import dbConnect from "../db";
import OwnedStoreLibrary from "../models/OwnedStoreLibrary";
import type { PlatformGame, PlatformSummary } from "../gameActivity/platformAchievements";
import type { OwnedStoreGame } from "../ownedStoreGames";
import { importSteamProfile, SteamProfileHidden, type SteamSummary } from "../gameActivity/steamProfile";

export const STEAM_SYNC_INTERVAL = 12 * 60 * 60 * 1000;
const RETRY_DELAY = 15 * 60 * 1000;
type ProfileSettings = {
  _id: string;
  sharing?: "friends" | "private";
  steam?: SteamSummary;
  platformSummary?: PlatformSummary;
  platformGames?: PlatformGame[];
  steamLibrary?: OwnedStoreGame[];
  steamLibraryHidden?: boolean;
  steamSyncAfter?: number;
  steamSyncIssue?: boolean;
};

export async function profileSettings() {
  await dbConnect();
  return mongoose.connection.collection<ProfileSettings>("gamingprofiles");
}

type Source = { source: string; games: OwnedStoreGame[]; updatedAt?: Date };
type Import = Source & { steamId?: string; syncAfter?: number; syncIssue?: boolean };
const warning = "We couldn’t refresh Steam. Check that Game details are public on Steam. Your other games are still here.";

// Profile and library are stored together so linking, switching and disconnecting
// are atomic. A separately imported library belongs to its own source.
async function linkedSteam(userId: string) {
  const table = await profileSettings();
  const read = () => table.findOne({ _id: userId }, {
    projection: { "steam.steamId": 1, "steam.updated": 1, steamLibrary: 1, steamLibraryHidden: 1, steamSyncAfter: 1, steamSyncIssue: 1 },
  });
  let profile = await read();
  const steamId = profile?.steam?.steamId;
  if (!steamId || !profile?.steam || profile.steamLibraryHidden) return {};
  const now = Date.now();
  // Older profiles have only statistics. Fetch all titles on the first visit,
  // never from the truncated playtime leaderboard. Limit retries across workers.
  if ((profile.steamSyncAfter ?? 0) <= now) {
    const scope = { _id: userId, "steam.steamId": steamId, "steam.updated": profile.steam.updated, steamLibraryHidden: { $ne: true } };
    const ticket = now + RETRY_DELAY;
    const lock = await table.updateOne({ ...scope, $or: [{ steamSyncAfter: { $exists: false } }, { steamSyncAfter: { $lte: now } }] },
      { $set: { steamSyncAfter: ticket } });
    if (lock.matchedCount) {
      const result = await refreshSteam(steamId);
      const fields = result ? {
        steam: result.steam, steamLibrary: result.games, steamSyncAfter: now + STEAM_SYNC_INTERVAL, steamSyncIssue: false,
      } : { steamSyncIssue: true };
      await table.updateOne({ ...scope, steamSyncAfter: ticket }, { $set: fields });
    }
    profile = await read();
  }
  if (!profile?.steam || profile.steamLibraryHidden) return {};
  const source = profile.steamLibrary?.length ? {
    source: "steam-profile", games: profile.steamLibrary, updatedAt: new Date(profile.steam.updated),
  } : undefined;
  return { source, issue: profile.steamSyncIssue || !source };
}

async function refreshSteam(steamId: string) {
  const key = process.env.STEAM_WEB_API_KEY?.trim();
  if (!key) return null;
  try {
    return await importSteamProfile(steamId, key, AbortSignal.timeout(5000));
  } catch (error) {
    // The URL in a fetch error can contain the API key.
    if (!(error instanceof SteamProfileHidden)) console.warn("[owned] Steam refresh unavailable");
    return null;
  }
}

async function importedStores(userId: string) {
  const read = () => OwnedStoreLibrary.find({ userId })
    .select("source games updatedAt steamId syncAfter syncIssue -_id").lean<Import[]>();
  let entries = await read();
  const manual = entries.find(row => row.source === "steam" && row.steamId);
  const now = Date.now();
  if (manual?.steamId && (manual.syncAfter ?? 0) <= now) {
    const scope = { userId, source: "steam", steamId: manual.steamId };
    const ticket = now + RETRY_DELAY;
    const lock = await OwnedStoreLibrary.updateOne({ ...scope, $or: [{ syncAfter: { $exists: false } }, { syncAfter: { $lte: now } }] },
      { $set: { syncAfter: ticket } }, { timestamps: false });
    if (lock.matchedCount) {
      const result = await refreshSteam(manual.steamId);
      // Never recreate an import that the player removed while Steam was responding.
      await OwnedStoreLibrary.updateOne({ ...scope, syncAfter: ticket },
        { $set: result ? { games: result.games, syncAfter: now + STEAM_SYNC_INTERVAL, syncIssue: false } : { syncIssue: true } },
        { timestamps: !!result });
    }
    entries = await read();
  }
  return {
    libraries: entries.map(({ source, games, updatedAt }) => ({ source, games, updatedAt })),
    issue: entries.some(row => row.syncIssue),
  };
}

/** Both the website and launcher consume the same private snapshots. */
export async function ownedSources(userId: string) {
  const [imports, linked] = await Promise.all([importedStores(userId), linkedSteam(userId)]);
  const libraries: Source[] = imports.libraries;
  if (linked.source) libraries.push(linked.source);
  return { libraries, warning: imports.issue || linked.issue ? warning : undefined };
}

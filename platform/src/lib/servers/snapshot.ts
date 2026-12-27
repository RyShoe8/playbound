import dbConnect from "@/lib/db";
import { instanceMemo } from "@/lib/instanceMemo";
import ServerListSnapshot from "@/lib/models/ServerListSnapshot";
import type { GameServer } from "./types";

export type Totals = { players: number; servers: number };
export type SnapshotRow = {
  slug: string;
  servers: GameServer[];
  playerCount: Totals | null;
  totals?: Totals | null;
  editionPlayers?: Record<string,number>;
  error: string | null;
  fetchedAt: Date;
  okAt: Date | null;
};

/** One provider's full snapshot, held per instance for 30 seconds. */
export async function loadSnapshot(slug: string): Promise<SnapshotRow | null> {
  return instanceMemo(`server-list-snapshot:${slug}`, 30_000, async () => {
    await dbConnect();
    return ServerListSnapshot.findOne({ slug }).lean<SnapshotRow>();
  });
}

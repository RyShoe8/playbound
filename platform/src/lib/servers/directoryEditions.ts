import type { GameServer } from "./types";

/**
 * Resolve the edition from a provider-controlled protocol ID when an older
 * snapshot lacks the explicit tag. Never guess from a host's display name.
 */
export function directoryEditions(slug: string, servers: readonly GameServer[]) {
  if (slug !== "morrowind" && slug !== "tes3mp") return servers;
  return servers.map(row => {
    if (row?.editionSlug || row?.sourceType === "playbound_hosted" ||
        !row?.id?.startsWith?.("tes3mp:")) return row;
    return { ...row, editionSlug: "tes3mp" };
  });
}

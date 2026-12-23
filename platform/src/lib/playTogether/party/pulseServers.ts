import { createHash } from "node:crypto";
import type { PartyDoc } from "@/lib/models/Party";
import { pulseSource } from "@/lib/servers/pulseSource";
import { eligiblePulseServers, pulseShortlist } from "@/lib/servers/pulseCandidates";
import type { GameServer } from "@/lib/servers/types";
import { editionVersionKey } from "@/lib/library/installedEditions";
import { checkConfigSync } from "./configSync";
import { candidateId, pulseRoster } from "./pulse";
import { parsePublicServer } from "./connect";

export async function partyServers(party: PartyDoc) {
  const [result, config] = await Promise.all([
    pulseSource(party.gameSlug, party.editionSlug),
    checkConfigSync(String(party._id), { doc: party }),
  ]);
  if ("error" in config || !result.supported) return null;
  const { sync } = config;
  // The party can omit a single installed edition. ET's public adapter
  // interprets that default as ET Legacy, including on older clients.
  const editionKey = (edition?: string | null) =>
    party.gameSlug === "wolfenstein-enemy-territory" && !edition ? "et-legacy" : editionVersionKey(edition);
  if (sync.hostUserId !== String(party.leaderId) || sync.gameSlug !== party.gameSlug ||
      editionKey(sync.editionSlug) !== editionKey(party.editionSlug) ||
      sync.modSlugs.length || sync.members.some(m => m.versionGaps?.length || (m.hasGame && !m.hasEdition))) return [];

  const version = config.hostEditionVersion?.match(/^release-\d{8}$/)?.[0];
  const eligible = eligiblePulseServers(party.gameSlug, party.editionSlug, result, Date.now(), version);
  if (result.error && !eligible.length) return null;
  return eligible.filter(s => s.maxPlayers! - s.players! >= party.members.length);
}

export function partyShortlist(servers: GameServer[]) {
  // Use the shared population order, without privileging the leader's region.
  return pulseShortlist(servers, null).map(({host, port}) => ({
    id: candidateId(servers.find(s => s.host === host && s.port === port)!),
    host, port,
  }));
}

export function retryContext(party: PartyDoc) {
  return createHash("sha256").update(JSON.stringify([
    party.leaderId, party.gameSlug, party.editionSlug, party.openRaMod, party.modSlugs, pulseRoster(party),
  ])).digest("hex");
}

// Called only under the first-launch lease. No later join, explicit selection
// or in-game update may run the retry. A failed lookup leaves joining intact.
export async function recheckPulseChoice(party: PartyDoc) {
  const pulse = party.publicServer?.pulse;
  if (!pulse || party.hostMode !== "public") return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const servers = await Promise.race([
      partyServers(party),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 600); }),
    ]);
    if (!servers) return;
    const current = servers.find(s => candidateId(s) === pulse.choice);
    const backup = pulse.backup && pulse.context === retryContext(party)
      ? servers.find(s => candidateId(s) === pulse.backup) : null;
    const selected = parsePublicServer(current || backup);
    if ("error" in selected) return { error: "The chosen room is no longer available for everyone. Pick another server." };
    return { publicServer: selected };
  } catch { return; }
  finally { clearTimeout(timer); }
}

import { confirmedWinner } from "../mixtape/rules";

type Result = { winner: string; checksum: string };
type Match = { host?: string; client?: string; reports?: Record<string, Result> };

// This describes the existing two-client protocol. Keep all identifiers and
// checksums server-side. An agreed result is useful but cannot identify a
// reserved court, its final score or which rematch finished.
export function hyperdiscResultSummary(sample: Match[] | null) {
  if (sample === null) return "Recent ranked match reports unavailable.";
  if (!sample.length) return "No unexpired ranked match reports in the last 24 hours.";
  let agreed = 0, pending = 0, disputed = 0;
  for (const { host, client, reports } of sample) {
    if (!host || !client || !reports || !Object.hasOwn(reports, host) || !Object.hasOwn(reports, client)) {
      pending++;
      continue;
    }
    const pair = [host, client];
    if (pair.every(id => typeof reports[id]?.checksum === "string" && /^-?\d{1,20}$/.test(reports[id].checksum)) &&
        confirmedWinner(reports, pair)) agreed++;
    else disputed++;
  }
  return `Last 24 hours, latest ${sample.length} ranked matches. Both players agreed on winner and checksum in ${agreed}. Waiting for reports in ${pending}. Conflicting or invalid in ${disputed}. Court, final score and rematch still need independent verification.`;
}

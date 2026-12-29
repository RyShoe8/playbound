import { INTEGRATION_SYSTEMS, isDoneStatus, type GameIntegrationReport, type IntegrationEntry, type IntegrationSystem } from "./types";

export const queues = {
  all: "All games",
  player: "Player issues",
  editions: "Edition checks",
  saves: "Save checks",
  servers: "Hosting checks",
  campaigns: "Campaign only",
  sessions: "Missing gameplay evidence",
  declined: "Declined campaigns",
} as const;
export type WorkQueue = keyof typeof queues;

export function gapKeys(report: GameIntegrationReport) {
  return INTEGRATION_SYSTEMS.filter(key => !isDoneStatus(report.systems[key].status));
}

export function reviewedSession(report: GameIntegrationReport): IntegrationEntry {
  const prior = report.systems.tested;
  if (prior.status !== "live") return prior;
  const evidence = report.evidence;
  const matches = evidence?.sessions.filter(s => s.edition === null) ?? [];
  if (!evidence || evidence.unavailable) return { status:"blocked", detail:"Gameplay evidence unavailable. Retry before changing this game." };
  return matches.length
    ? { status:"live", detail:matches.map(s => [s.platform,s.distribution,s.version,s.observed].join(" · ")).join(" / "), source:"Reviewed gameplay" }
    : { status:"todo", detail:"No current base game play session on file. Edition tests count separately." };
}

// A preview only. Do not write to catalog records, pipeline state or eligibility.
export function previewReport(report:GameIntegrationReport): GameIntegrationReport {
  const tested = reviewedSession(report);
  const systems = {...report.systems, tested};
  return {...report, systems, done:INTEGRATION_SYSTEMS.filter(key => isDoneStatus(systems[key].status)).length};
}

const playerChecks: IntegrationSystem[] = ["install","controls","party","lan","couch","multiplayer","launchFixes"];
export function inQueue(report:GameIntegrationReport, queue:WorkQueue) {
  if (queue === "all") return true;
  const gaps = gapKeys(report);
  switch (queue) {
    case "declined": return !!report.campaignReview?.declined;
    case "sessions": return reviewedSession(report).status !== "live";
    case "campaigns": return !report.campaignReview?.declined && gaps.length === 1 && gaps[0] === "campaigns";
    case "player": return gaps.some(key=>playerChecks.includes(key));
    case "editions": return gaps.includes("editions");
    case "servers": return gaps.includes("dedicatedServer") || gaps.includes("serverBots");
    case "saves": return gaps.includes("cloudSaves");
  }
}

export function reviewCounts(rows:GameIntegrationReport[]) {
  let complete=0, campaignOnly=0, other=0, declinedOnly=0, applicable=0, live=0, excluded=0, editions=0, sessions=0;
  for (const row of rows) {
    const gaps=gapKeys(row);
    if (!gaps.length) complete++;
    else if (gaps.length===1 && gaps[0]==="campaigns") {
      if (row.campaignReview?.declined) declinedOnly++;
      else campaignOnly++;
    } else other++;
    for(const key of INTEGRATION_SYSTEMS){
      if(row.systems[key].status==="na") excluded++;
      else applicable++;
      if(row.systems[key].status==="live") live++;
    }
    editions += row.editionIssues?.filter(item=>item.pending).length ?? 0;
    if (reviewedSession(row).status==="live") sessions++;
  }
  return {complete,campaignOnly,other,declinedOnly,applicable,live,excluded,editions,sessions};
}

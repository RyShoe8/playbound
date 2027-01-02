import type { IntegrationEntry } from "./types";
import { isPartyOnlyGame } from "@/lib/gameHost/partyOnlyGames";
import { rentalBarredReason } from "@/lib/dedicatedHosting/rentalsBarred";
import { KLEI_TOKEN_NEEDED } from "@/lib/gameHost/readiness";
import type { ServerOption } from "@/lib/gameHost/catalogSnapshot";
import checks from "../../../game-host/tools/catalog-room-results.json";

// Update only the two superseded catalog notes. A later operator note or
// a different recipe must win, even if this build still has a test report.
const resolvedNotes = new Map([
  ["mount-and-blade-warband", {
    prior: "The free TaleWorlds 1.174 Windows server initialized logs under Wine but never opened its game port. Verify the Native module on Windows or resolve the Wine startup stall.",
    detail: "Warband 1.174 ran a private Native mission under Wine and released UDP 7240 at shutdown. Six and ten slots were requested. Verify actual player counts and a client join.",
  }],
  ["mount-and-blade-ii-bannerlord", {
    prior: "Linux build 26569029 started loading Battle but reported missing module files and never opened the game port. Verify the server package and retest with a private TaleWorlds token.",
    detail: "Linux build 26569029 loaded multiplayer with the ASP.NET Core runtime and reached service discovery offline. Test with an authorized TaleWorlds token, then check the game port and an actual join.",
  }],
]);

type Option = Pick<ServerOption, "name" | "ready" | "verified" | "reason" | "testLabel"> &
  Partial<Pick<ServerOption, "key" | "recipe" | "testPassed">>;

// Only these reviewed restrictions apply solely to rentals. A changed note,
// an added edition, or missing live startup proof needs operator review.
const rentalOnly = new Map([
  ["firestorm:base", "Party servers are available. CQ-Rift and CQ-Fissure opened and released the same game port in private tests. Verify player counts and commercial hosting permission before rentals."],
  ["mechwarrior-living-legends:base", "Party hosting only. Two private 0.20.2 rooms passed player queries and port reuse. All 782 Windows files matched revision 26110801. Verify public reachability, customer isolation and rental permission before selling servers."],
]);

export function partyOnlyIntegration(options: readonly (Pick<ServerOption,
  "key" | "recipe" | "partyStartupVerified" | "reason" | "testPassed" | "eligible"> & Partial<Pick<ServerOption, "prerequisite">>)[]): IntegrationEntry | undefined {
  const [row] = options;
  // A party-only game keeps its rental note in the catalog, so follow that note as it changes.
  const reviewed = isPartyOnlyGame(row?.recipe) ? row.prerequisite : rentalOnly.get(row?.key);
  if (options.length !== 1 || row.key !== row.recipe + ":base" || row.eligible ||
      !row.partyStartupVerified || !row.testPassed || !reviewed || reviewed !== row.reason) return;
  const barred = rentalBarredReason(row.recipe);
  if (barred) return { status: "live", detail: "Party hosting only · Startup verified · Not for rent. " + barred,
    source: "Current VPS party recipe" };
  return { status: "live", detail: "Party hosting only · Startup verified · Rentals unavailable. " + row.reason,
    source: "Current VPS party recipe", rentalCheck: row.reason };
}

/**
 * Hosting that waits only for a recorded requirement (owned files, a key, a
 * licence or more testing) is a feature PlayBound does not offer yet, not a
 * fault. A failed startup, missing files or a stale check stays a problem.
 */
export function notOfferedIntegration(options: readonly (Option & { prerequisite?: string | null })[],
  partyHosted: (recipe: string) => boolean): IntegrationEntry | undefined {
  const waiting = options.filter(row => !row.ready || !row.verified);
  if (!waiting.length || waiting.some(row => row.testPassed === false || !row.recipe || partyHosted(row.recipe) ||
      (row.reason !== row.prerequisite && row.reason !== KLEI_TOKEN_NEEDED))) return;
  const notOffered = waiting.map(row => options.length > 1 ? row.name + " · " + row.reason : row.reason).join(" / ");
  const ready = options.filter(row => !waiting.includes(row));
  return ready.length
    ? { status: "live", source: "VPS installation and startup checks", notOffered,
        detail: serverIntegrationDetail(ready) + " / Not offered yet: " + notOffered }
    : { status: "na", source: "Hosting requirements", notOffered,
        detail: "PlayBound hosting not offered yet. Needs: " + notOffered };
}

/** A recorded requirement for a game the host has no server for at all. */
export function unstagedIntegration(current: IntegrationEntry, requirement: string | null | undefined): IntegrationEntry | undefined {
  if (!requirement || current.status !== "blocked" || current.detail !== requirement) return;
  return { status: "na", source: "Hosting requirements", notOffered: requirement,
    detail: "PlayBound hosting not offered yet. Needs: " + requirement };
}

// Velan's bundled Windows user agreement and https://knockoutcity.com/legal/user-agreement
// limit this build to personal use. A licensed managed offering would need a new review.
const personalServer = "Windows 10.0 build 13885734 authenticated a local test account on a password-protected server and disconnected. Verify an actual match and player counts. Velan limits use to personal, non-commercial play. Rentals need separate permission.";
export function personalHostingIntegration(options: readonly Pick<ServerOption,
  "key" | "reason" | "testPassed" | "testLabel" | "eligible" | "installed">[], steps: readonly string[]): IntegrationEntry | undefined {
  const [row] = options;
  if (options.length !== 1 || row.key !== "knockout-city:base" || row.reason !== personalServer ||
      row.testPassed !== null || row.testLabel !== "No startup result on this host" || row.eligible || row.installed ||
      !steps.some(step => step.includes("KnockoutCityServer.exe")) ||
      !steps.some(step => step.includes("-backend=HOST:23600"))) return;
  return { status: "na", source: "https://knockoutcity.com/legal/user-agreement",
    detail: "Personal hosting only. Windows Private Server Edition supports a player-run LAN server. PlayBound hosting and rentals are unavailable under the current license.",
    playerCheck: "Finish a private match on the player’s Windows server and confirm joins and departures. Local sign-in and disconnect passed." };
}

// Historical operator evidence only. Never use this for readiness, rentals,
// a different edition, or in place of an actual result from this host.
function privateTrial(row: Option) {
  if (row.ready || row.key !== row.recipe + ":base" || row.testLabel !== "No startup result on this host") return "";
  const progress = row.recipe && resolvedNotes.get(row.recipe);
  if (progress && progress.prior === row.reason) return progress.detail;
  const result = checks.rooms.find(r => r.slug === row.recipe && r.privateOnly && r.empty &&
    r.survivorRechecked && r.portsReleased);
  // More recent catalog reviews already include a paired test and the
  // next step. Keep those notes intact without repeating an older run.
  if (!result || row.reason.startsWith("Private Linux tests passed.")) return "";
  const [a,b] = result.slots;
  return "Private test " + checks.checkedUtc + " passed at 0/" + a + " and 0/" + b +
    " simultaneously. Both rooms were isolated and released their ports. " + row.reason;
}

export function serverIntegrationDetail(options: Option[]) {
  const pending = options.filter((row) => !row.ready || !row.verified);
  if (!options.length) return "No matching server inventory. Review the recipe.";
  return (pending.length ? pending : options).map(row => {
    const { name, reason, testLabel } = row;
    if (row.testPassed === false && testLabel === "Startup failed" && reason !== "Startup test failed")
      return name + " · Startup test failed · " + reason;
    if (reason === "Ready") return name + " · " + testLabel;
    if (testLabel === "Startup verified") return name + " · Startup passed. " + reason;
    if (reason === "Startup test failed" || testLabel === "Startup blocked")
      return name + " · " + reason;
    const staging = privateTrial(row);
    if (staging) return name + " · " + staging + " · No customer host result";
    return name + " · " + reason + " · " + testLabel;
  }).join(" / ");
}

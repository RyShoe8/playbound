/**
 * Per-game integration status: which PlayBound systems a game is wired into.
 *
 * Phase 1 of the add-game pipeline computes this from what already exists
 * (catalog fields, editions, mods and the code registries). Later phases store
 * it on the catalog entry as `integrations`, written by the Game integrator
 * job; the shape here is the one that will be stored.
 *
 * Types and labels only, so client components can import it.
 */

export const INTEGRATION_STATUSES = [
  "live",
  "todo",
  "running",
  "blocked",
  "failed",
  "na",
] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

/**
 * Nothing goes live without the PlayBound team testing it, so there is no
 * "unverified" state. Entries stored with it by earlier runs read as live.
 */
export function normalizeIntegrationStatus(value: unknown): unknown {
  return value === "unverified" ? "live" : value;
}

export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  live: "Live",
  todo: "To do",
  running: "Running",
  blocked: "Blocked",
  failed: "Failed",
  na: "Not applicable",
};

export const INTEGRATION_SYSTEMS = [
  "basics",
  "media",
  "hardware",
  "install",
  "launchFixes",
  "cloudSaves",
  "controls",
  "multiplayer",
  "party",
  "lan",
  "couch",
  "dedicatedServer",
  "serverBots",
  "campaigns",
  "playerCounter",
  "editions",
  "mods",
  "editorial",
  "tested",
  "soundtrack",
  "discord",
] as const;
export type IntegrationSystem = (typeof INTEGRATION_SYSTEMS)[number];

export const INTEGRATION_SYSTEM_LABELS: Record<IntegrationSystem, string> = {
  basics: "Basics",
  media: "Media",
  hardware: "Hardware",
  install: "Install & detection",
  launchFixes: "Launch fixes",
  cloudSaves: "Cloud saves",
  controls: "Controls",
  multiplayer: "Multiplayer type",
  party: "Party",
  lan: "LAN",
  couch: "Couch",
  dedicatedServer: "Dedicated server",
  serverBots: "Dedicated server bots",
  campaigns: "Campaign verification",
  playerCounter: "Player counter",
  editions: "Editions",
  mods: "Mods",
  editorial: "Editorial",
  tested: "Tested by PlayBound",
  soundtrack: "Soundtrack",
  discord: "Discord",
};

/** Short column headers for the catalog grid. */
export const INTEGRATION_SYSTEM_SHORT: Record<IntegrationSystem, string> = {
  basics: "Basics",
  media: "Media",
  hardware: "HW",
  install: "Install",
  launchFixes: "Fixes",
  cloudSaves: "Saves",
  controls: "Controls",
  multiplayer: "MP",
  party: "Party",
  lan: "LAN",
  couch: "Couch",
  dedicatedServer: "Server",
  serverBots: "Bots",
  campaigns: "Campaigns",
  playerCounter: "Counter",
  editions: "Editions",
  mods: "Mods",
  editorial: "Editorial",
  tested: "Tested",
  soundtrack: "OST",
  discord: "Discord",
};

export const INSTALL_PLATFORMS = ["windows", "macos", "linux", "web", "android", "ios"] as const;
export type InstallPlatform = (typeof INSTALL_PLATFORMS)[number];

export const INSTALL_PLATFORM_LABELS: Record<InstallPlatform, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  web: "Web",
  android: "Android",
  ios: "iOS",
};

export type IntegrationEntry = {
  /** Follow-up work for a configured route, separate from operational failures. */
  playerCheck?: string;
  rentalCheck?: string;
  /** What a missing feature waits for when PlayBound does not offer it yet: files, a key or a licence. */
  notOffered?: string;
  status: IntegrationStatus;
  /** One line a person can act on: what is wired, or what is missing. */
  detail: string;
  /** Where the answer came from today (a catalog field, a code registry). */
  source?: string;
};

export type PlatformInstallEntry = IntegrationEntry & { platform: InstallPlatform; locateOnly?: boolean };

export const campaignLevels = ["Verified","Supported","Partial","Unsupported","Not applicable","Needs review"] as const;
export type GameIntegrationReport = {
  evidence?: {
    sessions: { edition: string | null; platform: string; version: string; observed: string; distribution: string }[];
    unavailable: boolean;
    editions: { slug: string; name: string; version: string; pending: boolean; platforms: string[];
      flag: "Set" | "Pending" | "Missing" | "No database row" | "Unavailable" }[];
    campaign: "Result verified" | "Ready to test" | "History unavailable" | null;
  };
  partyCheck?: import("../multiplayer/partyCoverage").PartyCheck;
  clientInspection?: import("../events/campaignClientInspection").ClientInspection;
  campaignReview?: import("../events/campaignReview").CampaignReview;
  campaignHost?: import("../events/campaignHostProbe").HostProbe;
  editionIssues?: { id: string; name: string; gaps: string[]; pending: boolean }[];
  media?: import("./media").MediaRow[];
  artworkReview?:string[];
  experience?: { label: string; status: "configured" | "review" | "na"; detail: string }[];
  slug: string;
  title: string;
  catalogStatus: string;
  systems: Record<IntegrationSystem, IntegrationEntry>;
  /** One entry per platform the game claims. */
  installPlatforms: PlatformInstallEntry[];
  /** Systems that are live or not applicable, out of all systems. */
  done: number;
  total: number;
};

/** Worst first, for rolling several entries into one. */
const SEVERITY: Record<IntegrationStatus, number> = {
  failed: 0,
  blocked: 1,
  todo: 2,
  running: 3,
  live: 5,
  na: 6,
};

export function worstStatus(statuses: IntegrationStatus[]): IntegrationStatus {
  if (!statuses.length) return "na";
  return statuses.reduce((worst, s) => (SEVERITY[s] < SEVERITY[worst] ? s : worst));
}

export function isDoneStatus(status: IntegrationStatus): boolean {
  return status === "live" || status === "na";
}

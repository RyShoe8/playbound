import { diagnosticLines, parseLauncherDiagnostics, type LauncherDiagnostics } from "./telemetry/server/launcherDiagnostics";
import crypto from "crypto";
import dbConnect from "@/lib/db";
import BugReport from "@/lib/models/BugReport";
import type { BugReportSource } from "@/lib/bugReports";
import { UPDATE_FAILURE_EVENT, updateFailureReceipt } from "@/lib/gameHost/updateFailureReceipt";

const MAX_MESSAGE_SAMPLES = 5;

export type AutoBugInput = {
  event: string;
  source: BugReportSource;
  code?: string | null;
  message?: string | null;
  gameSlug?: string | null;
  editionSlug?: string | null;
  gameTitle?: string | null;
  launcherVersion?: string | null;
  platform?: string | null;
  osVersion?: string | null;
  architecture?: string | null;
  userAgent?: string | null;
  userId?: string | null;
  phase?: string | null;
  diagnostics?: LauncherDiagnostics;
  crashId?: string | null;
  operationId?: string | null;
  recipeHash?: string | null;
  recipeSource?: string | null;
  stage?: string | null;
  exitCode?: number | null;
  signal?: string | null;
  stderrTail?: string | null;
  exeBasename?: string | null;
  version?: string | null;
  versionLabel?: string | null;
  repo?: string | null;
  assetPattern?: string | null;
  httpStatus?: number | null;
  morrowindDataFound?: boolean | null;
  openmwCfgWritten?: boolean | null;
  couchSessionId?: string | null;
  transport?: string | null;
  connectionState?: string | null;
  iceState?: string | null;
  profileKey?: string | null;
  serverName?: string | null;
  installationUpdateJobId?: string | null;
};

function hashMessage(message: string): string {
  return crypto.createHash("sha256").update(message.slice(0, 400)).digest("hex").slice(0, 16);
}

/** Stable key so identical open failures bump one bug instead of flooding Admin. */
export function autoBugFingerprint(input: AutoBugInput): string {
  const isServerOrStream =
    input.event === "remote_play_failed" ||
    input.event === "couch_failed" ||
    input.event.startsWith("community_server_");
  const frame = input.event === "error" && input.source === "launcher" ? input.diagnostics?.frames[0] : null;
  const parts = [
    input.event,
    input.source,
    input.code || "UNKNOWN",
    input.gameSlug || "",
    input.editionSlug || "",
    isServerOrStream
      ? input.phase || "unknown"
      : hashMessage(String(input.message || "")),
    ...(frame ? [hashMessage(frame)] : []),
  ];
  return parts.join("|").slice(0, 240);
}


/** Append a distinct message sample (newest last), capped. */
export function pushMessageSample(
  samples: string[] | null | undefined,
  message: string,
  max = MAX_MESSAGE_SAMPLES
): string[] {
  const next = Array.isArray(samples) ? [...samples] : [];
  const trimmed = message.slice(0, 500);
  if (!trimmed) return next;
  if (next[next.length - 1] === trimmed) return next;
  const withoutDup = next.filter((s) => s !== trimmed);
  withoutDup.push(trimmed);
  return withoutDup.slice(-max);
}

/** Human-readable description block for Admin bugs. */
export function buildAutoBugDescription(input: AutoBugInput, message: string): string {
  const code = String(input.code || "UNKNOWN").slice(0, 80);
  return [
    `Auto-reported from telemetry \`${input.event}\`.`,
    `Code: ${code}`,
    input.phase ? `Phase: ${input.phase}` : null,
    input.crashId ? 'Incident: ' + input.crashId : null,
    ...diagnosticLines(input.diagnostics),
    input.operationId ? `Save operation reference: ${input.operationId}` : null,
    input.recipeHash ? `Save recipe: ${input.recipeHash} (${input.recipeSource || "unknown"})` : null,
    input.stage ? `Save stage: ${input.stage}` : null,
    input.serverName ? `Server: ${input.serverName}` : null,
    input.profileKey ? `Profile key: ${input.profileKey}` : null,
    input.installationUpdateJobId ? `Update job: ${input.installationUpdateJobId}` : null,
    input.gameSlug ? `Game: ${input.gameTitle || input.gameSlug}` : null,
    input.editionSlug ? `Edition: ${input.editionSlug}` : null,
    input.osVersion ? `OS: ${input.osVersion}` : null,
    input.architecture ? `Arch: ${input.architecture}` : null,
    input.couchSessionId ? `Couch session: ${input.couchSessionId}` : null,
    input.transport ? `Transport: ${input.transport}` : null,
    input.connectionState ? `Connection: ${input.connectionState}` : null,
    input.iceState ? `ICE: ${input.iceState}` : null,
    input.exitCode != null ? `Exit code: ${input.exitCode}` : null,
    input.signal ? `Signal: ${input.signal}` : null,
    input.exeBasename ? `Exe: ${input.exeBasename}` : null,
    input.repo ? `Repo: ${input.repo}` : null,
    input.assetPattern ? `Asset pattern: ${input.assetPattern}` : null,
    input.version || input.versionLabel
      ? `Version: ${input.versionLabel || input.version}`
      : null,
    input.httpStatus != null ? `HTTP: ${input.httpStatus}` : null,
    typeof input.morrowindDataFound === "boolean"
      ? `Morrowind data found: ${input.morrowindDataFound}`
      : null,
    typeof input.openmwCfgWritten === "boolean"
      ? `openmw.cfg written: ${input.openmwCfgWritten}`
      : null,
    input.stderrTail ? `Stderr:\n${String(input.stderrTail).slice(0, 1500)}` : null,
    "",
    message.slice(0, 4000),
  ]
    .filter((line) => line !== null)
    .join("\n")
    .slice(0, 8000);
}

/**
 * Create or bump an auto-generated Admin bug from telemetry.
 * Best-effort: never throws to the telemetry ingest path.
 */
async function upsertAutoBugReport(input: AutoBugInput): Promise<void> {
  try {
    const message = String(input.message || "").trim() || "No message";
    const code = String(input.code || "UNKNOWN").slice(0, 80);
    const fingerprint = autoBugFingerprint(input);
    const now = new Date();

    await dbConnect();

    const updateReceipt = input.event === UPDATE_FAILURE_EVENT ? updateFailureReceipt(input.installationUpdateJobId) : null;
    if (updateReceipt) {
      await BugReport.updateOne({ _id: updateReceipt }, { $setOnInsert: {
        title: `[Server update] ${input.gameSlug || "unknown"} · ${code}`.slice(0, 160),
        description: buildAutoBugDescription(input, message), source: "website",
        autoGenerated: true, fingerprint, errorCode: code, gameSlug: input.gameSlug,
        phase: input.phase, messageSamples: [message.slice(0, 500)], occurrenceCount: 1,
        lastSeenAt: now, submitterName: "Auto", status: "open",
        pageUrl: "/admin/connect/game-servers",
      } }, { upsert: true });
      return;
    }

    const existing = await BugReport.findOne({
      fingerprint,
      autoGenerated: true,
      status: { $in: ["open", "reviewing"] },
    });

    if (existing) {
      existing.occurrenceCount = (existing.occurrenceCount || 1) + 1;
      existing.lastSeenAt = now;
      if (input.launcherVersion) existing.launcherVersion = input.launcherVersion.slice(0, 40);
      if (input.platform) existing.platform = input.platform.slice(0, 40);
      if (input.osVersion) existing.osVersion = input.osVersion.slice(0, 80);
      if (input.architecture) existing.architecture = input.architecture.slice(0, 40);
      if (input.phase) existing.phase = input.phase.slice(0, 80);
      if (input.exitCode != null) existing.exitCode = input.exitCode;
      existing.messageSamples = pushMessageSample(existing.messageSamples, message);
      existing.description = buildAutoBugDescription(input, message);
      await existing.save();
      return;
    }

    const launcherLabel = input.event === "error" && input.source === "launcher"
      ? input.exeBasename || input.diagnostics?.frames[0] || "Launcher" : null;
    const slugLabel = input.gameSlug || launcherLabel || (input.event === "remote_play_failed" ? "Remote Play" : input.event === "couch_failed" ? "Couch co-op" : "unknown");
    const title = `[${input.event}] ${slugLabel} · ${code}`.slice(0, 160);

    await BugReport.create({
      title,
      description: buildAutoBugDescription(input, message),
      source: input.source === "website" ? "website" : "launcher",
      autoGenerated: true,
      fingerprint,
      errorCode: code,
      gameSlug: input.gameSlug || null,
      editionSlug: input.editionSlug || null,
      phase: input.phase || null,
      exitCode: input.exitCode != null ? input.exitCode : null,
      messageSamples: pushMessageSample([], message),
      occurrenceCount: 1,
      lastSeenAt: now,
      launcherVersion: input.launcherVersion || null,
      platform: input.platform || null,
      osVersion: input.osVersion || null,
      architecture: input.architecture || null,
      userAgent: input.userAgent || null,
      submittedBy: input.userId || null,
      submitterName: "Auto",
      status: "open",
    });
  } catch (err) {
    if (input.event === UPDATE_FAILURE_EVENT && updateFailureReceipt(input.installationUpdateJobId)) throw err;
    console.error("upsertAutoBugReport failed:", err);
  }
}

/**
 * True when a failure says the player's own machine had no network.
 *
 * `EAI_AGAIN` is a DNS resolver timeout and `ENETUNREACH`/`ENETDOWN` mean the
 * stack had no route at all. The launcher retries each mirror and then every
 * source before it reports, so one of these surviving to telemetry means no
 * host resolved — a laptop that woke on a dead wifi, a VPN mid-handshake.
 * Filing that against the game produces a bug nobody can act on, sitting in
 * Admin under a healthy catalog entry and pointing at an upstream mirror that
 * was never down. Genuine mirror deaths (HTTP 404, ENOTFOUND on one host,
 * checksum mismatches) still report.
 */
export function isClientNetworkFailure(message: string | null | undefined): boolean {
  const text = String(message || "");
  // Chromium's names for a connection the player's own machine, proxy, VPN
  // or firewall refused (the launcher's update check runs in Chromium).
  return /\b(EAI_AGAIN|ENETUNREACH|ENETDOWN)\b/i.test(text) ||
    /net::ERR_(INTERNET_DISCONNECTED|NETWORK_CHANGED|NETWORK_ACCESS_DENIED|ADDRESS_UNREACHABLE|TUNNEL_CONNECTION_FAILED|PROXY_CONNECTION_FAILED)\b/.test(text);
}

function propString(props: Record<string, unknown>, key: string): string | null {
  const v = props[key];
  return typeof v === "string" ? v : null;
}

function propNumber(props: Record<string, unknown>, key: string): number | null {
  const v = props[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function propBool(props: Record<string, unknown>, key: string): boolean | null {
  const v = props[key];
  return typeof v === "boolean" ? v : null;
}

/** Map a saved telemetry event into an auto bug when applicable. */
export async function maybeUpsertAutoBugFromTelemetry(opts: {
  event: string;
  properties?: Record<string, unknown>;
  userId?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  const event = opts.event;
  const failureEvents = new Set([
    "launch_failed",
    "install_failed",
    "error",
    "party_hosted_failed",
    "party_chat_failed",
    "exe_locate_failed",
    "party_lan_failed",
    "party_failed",
    "remote_play_failed",
    "couch_failed",
    "community_server_failed",
    "community_server_stop_failed",
    "community_server_reconcile_failed",
    "community_server_recovery_exhausted",
    UPDATE_FAILURE_EVENT,
  ]);
  if (!failureEvents.has(event)) return;

  const props = opts.properties || {};
  const area = typeof props.area === "string" ? props.area : "";
  // party_failed covers Discord/sync/host/etc — only auto-bug NetBird/LAN.
  if (event === "party_failed" && area !== "lan") return;

  const failureMessage = typeof props.message === "string" ? props.message : null;
  // A dead client network is not a broken game download, but it is exactly
  // the kind of Remote Play/Couch connection failure this Bugs feed diagnoses.
  // The launcher (0.3.235+) has already decided its update check failed on
  // the player's own network; that is not a bug for this feed.
  if (props.code === "LAUNCHER_UPDATE_OFFLINE") return;
  if (isClientNetworkFailure(failureMessage) && event !== "remote_play_failed" && event !== "couch_failed" && event !== UPDATE_FAILURE_EVENT) return;

  // Background device heartbeats/polling timing out are routine network jitter, not actionable bugs.
  const phase = propString(props, "phase");
  if (
    (phase === "host_poll" || phase === "registration") &&
    /aborted|timeout/i.test(failureMessage || "")
  ) {
    return;
  }

  const sourceProp = typeof props.source === "string" ? props.source : "";
  const source: BugReportSource = sourceProp === "website" ? "website" : "launcher";

  const code =
    typeof props.code === "string"
      ? props.code
      : typeof props.status === "number"
        ? `NETBIRD_${props.status}`
        : event === "party_lan_failed" || area === "lan"
          ? "NETBIRD_PROVISION_FAILED"
          : null;

  await upsertAutoBugReport({
    event,
    source,
    code,
    message: failureMessage,
    diagnostics: event === "error" && source === "launcher" ? parseLauncherDiagnostics(props.diagnostics) : undefined,
    crashId: event === "error" && source === "launcher" ? propString(props, "crashId")?.slice(0, 36) : null,
    gameSlug: propString(props, "gameSlug"),
    editionSlug: propString(props, "editionSlug"),
    gameTitle: propString(props, "gameTitle"),
    launcherVersion: propString(props, "launcherVersion"),
    platform: propString(props, "platform"),
    osVersion: propString(props, "osVersion"),
    architecture: propString(props, "architecture"),
    phase:
      propString(props, "phase") ||
      propString(props, "op") ||
      area ||
      null,
    exitCode: propNumber(props, "exitCode"),
    signal: propString(props, "signal"),
    stderrTail: propString(props, "stderrTail"),
    exeBasename: propString(props, "exeBasename"),
    version: propString(props, "version"),
    versionLabel: propString(props, "versionLabel"),
    repo: propString(props, "repo"),
    assetPattern: propString(props, "assetPattern"),
    httpStatus: propNumber(props, "httpStatus"),
    operationId: propString(props, "operationId"),
    recipeHash: propString(props, "recipeHash"),
    recipeSource: propString(props, "recipeSource"),
    stage: propString(props, "stage"),
    morrowindDataFound: propBool(props, "morrowindDataFound"),
    openmwCfgWritten: propBool(props, "openmwCfgWritten"),
    couchSessionId: propString(props, "couchSessionId"),
    transport: propString(props, "transport"),
    connectionState: propString(props, "connectionState"),
    iceState: propString(props, "iceState"),
    profileKey: propString(props, "profileKey"),
    serverName: propString(props, "serverName"),
    installationUpdateJobId: propString(props, "installationUpdateJobId"),
    userAgent: opts.userAgent || null,
    userId: opts.userId || null,
  });
}


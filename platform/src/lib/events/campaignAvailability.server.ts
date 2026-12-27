import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { fetchGameHostHealth, getGameHostPublicIp, type GameHostHealth } from "@/lib/gameHost/client";
import { inspectRecipe } from "@/lib/gameHost/readiness";
import { inPreview } from "@/lib/preview";
import { missions, type MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import { buildMatches } from "./campaignLibrary";
import { campaignChecklist, checklistIssue, type ChecklistItem } from "./campaignChecklist";
import { manifest } from "./campaignMissions";
import { riotSetupIssue } from "./valorant.server";

type Setting = { _id: string; active: boolean; updatedBy: string; updatedAt: Date };
const initial = new Set(["dead-letter", "northline"]);
const soloGames = new Set(["mindustry"]);

// The checklist only changes with a release.
const checked = new Map<string, ChecklistItem[]>();
function checklistOf(card: MissionCard) {
  const known = checked.get(card.key) ?? campaignChecklist(card);
  checked.set(card.key, known);
  return known;
}

async function settings() {
  await dbConnect();
  const db = mongoose.connection.db;
  if (!db) throw Error("Campaign settings unavailable");
  return db.collection<Setting>("campaign_settings");
}

export async function setCampaignActive(key: string, active: boolean, actor: string) {
  if (!missions.some(m => m.key === key)) throw Error("Unknown campaign");
  await (await settings()).updateOne({ _id: key }, {
    $set: { active, updatedBy: actor, updatedAt: new Date() },
  }, { upsert: true });
}

export function siteRoomsEnabled() {
  return inPreview("party") && process.env.PLAYBOUND_CAMPAIGN_ROOMS === "1";
}

function roomIssue(card: MissionCard, health?: GameHostHealth) {
  const { slug, key } = card;
  if (slug === "valorant") return riotSetupIssue();
  if (!health?.ok) return "Game host unavailable";
  if (!health.campaignRooms) return "Rooms are off on the game host";
  if (card.library && !health.campaignLibrary) return "Update the game server software";
  if (!health.publicIp && !getGameHostPublicIp()) return "Missing game server address";
  const state = inspectRecipe(health, slug);
  if (!state.ready) return state.reason;
  const { build } = manifest(slug, card.library ? key : undefined);
  if (card.library ? !buildMatches(state.version, build) : state.version !== build) return "Requires build " + build;
  return state.verified ? null : "Startup test needed";
}

// Only new starts use this list. Keep progress, reconnects and result collection independent.
export async function campaignAvailability() {
  const site = siteRoomsEnabled();
  const [overrides, host] = await Promise.all([
    settings().then(table => table.find({}, { projection: { active: 1 } }).toArray()),
    site ? fetchGameHostHealth() : null,
  ]);
  return missions.map(card => {
    const { key, slug, title, game } = card;
    const library = !!card.library;
    const active = overrides.find(row => row._id === key)?.active ?? initial.has(key);
    const checklist = checklistOf(card);
    const issue = checklistIssue(checklist) ?? (site ? roomIssue(card, host?.configured ? host.health : undefined) : "Rooms are off on the site");
    const solo = (library ? card.min === 1 : soloGames.has(slug)) && !!host?.configured && host.health.campaignSolo === true;
    return { key, slug, title, game, active, issue, solo, library, checklist };
  });
}

type Keys = { startable: string[]; solo: string[] };
/** Game names cover the one campaign PlayBound wrote per game, for launchers that know no others. Keys cover all. */
export async function openCampaigns(): Promise<Keys & { keys: Keys }> {
  if (!siteRoomsEnabled()) return { startable: [], solo: [], keys: { startable: [], solo: [] } };
  const rows = (await campaignAvailability()).filter(row => row.active && !row.issue);
  const own = rows.filter(row => !row.library);
  return {
    startable: own.map(row => row.slug), solo: own.filter(row => row.solo).map(row => row.slug),
    keys: { startable: rows.map(row => row.key), solo: rows.filter(row => row.solo).map(row => row.key) },
  };
}

export async function startableGames() {
  return (await openCampaigns()).startable;
}

// Signed-out visitors only need to know what they could play. One check a
// minute is enough, however many of them open the page.
let guestView: { at: number; open: Promise<{ games: string[]; keys: string[] }> } | undefined;
export function guestSoloGames(now = Date.now()) {
  if (!guestView || now - guestView.at > 60_000)
    guestView = { at: now, open: openCampaigns().then(open => ({ games: open.solo, keys: open.keys.solo })).catch(() => ({ games: [], keys: [] })) };
  return guestView.open;
}

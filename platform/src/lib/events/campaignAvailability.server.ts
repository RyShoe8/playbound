import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { fetchGameHostHealth, getGameHostPublicIp, type GameHostHealth } from "@/lib/gameHost/client";
import { inspectRecipe } from "@/lib/gameHost/readiness";
import { inPreview } from "@/lib/preview";
import { isTrial } from "../../../public/library-owned/campaignTrials.mjs";
import { routeFor } from "./campaignRoutes";
import { previewCards } from "../../../public/library-owned/campaignSamples.mjs";
import { manifest } from "./campaignMissions";
import { duelPlan } from "./campaignDuels";
import { riotSetupIssue } from "./valorant.server";
import { resultCapture } from "./campaignReview";
import audit from "./campaignAudit.json";

import { managedCard } from "./campaignScoring";

export const managedCampaigns = previewCards.filter(managedCard);
type Setting = { _id: string; active: boolean; updatedBy: string; updatedAt: Date };
const soloGames = new Set(["mindustry"]);

async function settings() {
  await dbConnect();
  const db = mongoose.connection.db;
  if (!db) throw Error("Campaign settings unavailable");
  return db.collection<Setting>("campaign_settings");
}

export async function setCampaignActive(key: string, active: boolean, actor: string) {
  if (!managedCampaigns.some(m => m.key === key)) throw Error("Unknown campaign");
  await (await settings()).updateOne({ _id: key }, {
    $set: { active, updatedBy: actor, updatedAt: new Date() },
  }, { upsert: true });
  guestView = undefined;
}

export function siteRoomsEnabled() {
  return inPreview("party") && process.env.PLAYBOUND_CAMPAIGN_ROOMS === "1";
}

export async function trialActive(key:string) {
  const card=managedCampaigns.find(row=>row.key===key);
  return siteRoomsEnabled() && isTrial(card) && (await (await settings()).findOne({_id:key}))?.active!==false;
}

function roomIssue(slug: string, health?: GameHostHealth,key?:string) {
  if (slug === "valorant") return riotSetupIssue();
  if (!health?.ok) return "Game host unavailable";
  if (!health.campaignRooms) return "Rooms are off on the game host";
  if (!health.publicIp && !getGameHostPublicIp()) return "Missing game server address";
  if (routeFor(key)) return health.campaignRoutes?.includes(key!) ? null : "Campaign verification needed on the game host";
  const state = inspectRecipe(health, slug);
  if (!state.ready) return state.reason;
  // An older agent would open an ordinary room and never report a result.
  if (duelPlan(slug) && !health.campaignDuels?.includes(slug)) return "Game host update needed";
  const { build } = manifest(slug);
  if (state.version !== build) return "Requires build " + build;
  return state.verified ? null : "Startup test needed";
}

// Only new starts use this list. Keep progress, reconnects and result collection independent.
export async function campaignAvailability() {
  const site = siteRoomsEnabled();
  const [overrides, host] = await Promise.all([
    settings().then(table => table.find({}, { projection: { active: 1 } }).toArray()),
    site ? fetchGameHostHealth() : null,
  ]);
  return managedCampaigns.map(({ key, slug, title, game }) => {
    // Campaigns are on until an admin turns one off. The checks above still decide what can start.
    const active = overrides.find(row => row._id === key)?.active ?? true;
    const trial=isTrial({key,slug});
    const issue = site ? trial ? null : roomIssue(slug, host?.configured ? host.health : undefined,key) : "Rooms are off on the site";
    const solo = !routeFor(key) && soloGames.has(slug) && !!host?.configured && host.health.campaignSolo === true;
    const test = trial ? {
      reader:resultCapture(slug),
      next:audit[slug as keyof typeof audit]?.next ?? "Verify the server result and roster."
    } : null;
    return { key, slug, title, game, active, issue, solo, trial, test };
  });
}

export async function openCampaigns(includeTesting=false): Promise<{ routes:string[]; startable: string[]; solo: string[]; trials:string[] }> {
  if (!siteRoomsEnabled()) return { routes:[], startable: [], solo: [], trials:[] };
  const rows = (await campaignAvailability()).filter(row => row.active && !row.issue);
  return { trials:includeTesting ? rows.filter(row=>row.trial).map(row=>row.key) : [], routes:rows.filter(row=>!row.trial && routeFor(row.key)).map(row=>row.key), startable: rows.filter(row=>!row.trial && !routeFor(row.key)).map(row => row.slug), solo: rows.filter(row => !row.trial && row.solo).map(row => row.slug) };
}

export async function startableGames() {
  return (await openCampaigns()).startable;
}

// Signed-out visitors only need to know what they could play. One check a
// minute is enough, however many of them open the page.
let guestView: { at: number; data: Promise<{solo:string[]; trials:string[]}> } | undefined;
export function guestCampaigns(now = Date.now()) {
  if (!guestView || now - guestView.at > 60_000)
    guestView = { at: now, data: openCampaigns().then(({solo})=>({solo,trials:[]})).catch(() => ({solo:[],trials:[]})) };
  return guestView.data;
}
export async function guestSoloGames(now = Date.now()) {
  return (await guestCampaigns(now)).solo;
}

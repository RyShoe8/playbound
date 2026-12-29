import { validPlatformDownload } from "../officialDownload";
import type { GameIntegrationReport, IntegrationSystem } from "./types";
import type { Edition } from "@/lib/editionTypes";
import type { GameEnhancement } from "@/lib/launcherEnhancements";
import { desktopRecipeVerdict, toInstallPlatform, usesManagedCore } from "./installPlatforms";

const validLink = (value?:string|null) => {
  try { return !!value && ["https:", "http:"].includes(new URL(value).protocol); }
  catch { return false; }
};

// Only accept Steam targets the launcher can hand off without arguments.
// Other protocols, commands and free-form paths are not install targets.
function externalInstallerLink(url?: string | null): boolean {
  return validLink(url) || /^steam:\/\/(?:(?:run|install)\/[1-9]\d{0,9}|url\/CommunityFilePage\/[1-9]\d{0,19})$/i.test(url ?? "");
}

// Check each edition independently. A valid base-game route must not hide
// an empty configuration for an alternate build on one of its platforms.
export function editionReview(editions: Edition[], basePlatforms: string[], gameSlug?: string) {
  const gaps:string[]=[];
  let steam=false, epic=false;
  for(const edition of editions){
    if(edition.virtual || edition.status==="archived" || edition.status==="deprecated") continue;
    const cfg=edition.installConfig;
    const method=edition.installMethod;
    steam ||= method==="steam" || Boolean(cfg?.playbound_installer?.steamAppId);
    epic ||= method==="epic";
    const platforms=new Set((edition.platforms?.length?edition.platforms:basePlatforms).map(toInstallPlatform));
    const name=edition.name||edition.slug;
    if(method==="playbound_installer"||method==="official_download"){
      let checked=false;
      for(const platform of platforms){
        if(platform!=="windows" && platform!=="macos" && platform!=="linux")continue;
        checked=true;
        const download=cfg?.official_download;
        const override=download?.platformUrls?.[platform];
        const ready=method==="playbound_installer"
          ? usesManagedCore(gameSlug ?? edition.gameSlug, edition) || desktopRecipeVerdict({enabled:true,...cfg?.playbound_installer},platform)?.status==="live"
          : override != null ? validPlatformDownload(override, platform) : platform==="windows" && validLink(download?.url);
        if(!ready)gaps.push(name+" ("+platform+")");
      }
      if(!checked)gaps.push(name);
      continue;
    }
    const ready=method==="steam"?/^[1-9]\d{0,9}$/.test(cfg?.steam?.appId||"")
      :method==="epic"?Boolean(cfg?.epic?.productSlug?.trim()||validLink(cfg?.epic?.launchUrl))
      :method==="gog"?validLink(cfg?.gog?.productUrl)
      :method==="itch"?validLink(cfg?.itch?.pageUrl)
      :method==="external_installer"?externalInstallerLink(cfg?.external_installer?.url)
      :method==="manual"?cfg?.manual?.steps?.some(s=>s.text?.trim())
      :method==="browser"?validLink(cfg?.browser?.playUrl)
      :method==="mobile_store"?(platforms.has("android")||platforms.has("ios")) &&
        (!platforms.has("android")||validLink(cfg?.mobile_store?.androidUrl)) &&
        (!platforms.has("ios")||validLink(cfg?.mobile_store?.iosUrl))
      :false;
    if(!ready)gaps.push(name);
  }
  return {gaps,steam,epic};
}

type Inputs = {
  desktop: boolean;
  multiplayer: boolean;
  windows: boolean;
  store: boolean;
  client: boolean;
  hasArt: boolean;
  options: boolean;
  pulse?: GameEnhancement;
  editionGaps: string[];
  systems: GameIntegrationReport["systems"];
};

/** Configuration evidence only. Never stamps a gameplay check or changes publication. */
export function reviewExperience(input: Inputs) {
  const { desktop, multiplayer, windows, store, client, hasArt, options, systems, editionGaps } = input;
  const configured = (...keys: IntegrationSystem[]) =>
    keys.every(key => ["live", "na"].includes(systems[key].status));
  const installed = systems.install.status === "live";
  const tracked = windows && client && installed;
  const checks: NonNullable<GameIntegrationReport["experience"]> = [];
  function add(label: string, applies: boolean, ready: boolean, detail: string) {
    checks.push({label, status: !applies ? "na" : ready ? "configured" : "review", detail});
  }
  add("Quiet startup", desktop && windows && store, installed && client,
    "Check Steam handoff and game process detection. Epic quiet launch depends on local import data.");
  add("Launch artwork", desktop, hasArt, "Supply a cover or landscape screenshot for the launch screen.");
  add("Control Center", desktop, configured("controls"), "Check bindings and overlay hints.");
  add("TV navigation", desktop, configured("controls","install"), "Verify controller navigation through any required prompts.");
  add("Display profile", desktop && windows, tracked, "Confirm the game window belongs to the playable executable before resizing.");
  add("Launch preparation", desktop, installed && !editionGaps.length && configured("cloudSaves","controls"),
    editionGaps.length ? "Review edition install data for "+editionGaps.join(", ") : "Review detection, input and save applicability.");
  add("Recovery", desktop, installed && configured("launchFixes"), "Review launch fixes and safe default settings.");
  add("Session milestones", desktop, tracked, "Verify session tracking separately from store achievements.");
  add("Library details", true, configured("basics","media","editorial"), "Check title, metadata, artwork and editorial.");
  add("Download queue", desktop, installed && !editionGaps.length, "Review every listed install route. External clients own their downloads.");
  const { pulse } = input;
  add("PlayBound Pulse", !!pulse, true, [pulse?.editions?.join(", "), pulse?.platforms?.join(", "), pulse?.detail].filter(Boolean).join(" · "));
  add("Game switching", desktop && windows, tracked, "Confirm the tracked process owns a game window. Store handoffs may need the system switcher.");
  add("Compatibility setup", desktop, configured("hardware","launchFixes") && installed, "Check prerequisites and supported graphics fixes.");
  add("Performance options", desktop, options, "Review supported graphics or launch options. Do not add unsupported flags.");
  add("Party launch", desktop && multiplayer, systems.party.status === "live" && installed && !editionGaps.length,
    "Check the party route, required editions and mod versions.");
  return checks;
}

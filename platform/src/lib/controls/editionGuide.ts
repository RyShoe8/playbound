import type { GameControls } from "./types";
import type { Edition } from "../editionTypes";

export interface EditionGuide {
  title: string;
  manual: boolean;
  description: string;
  source: string;
  rows: [string,string][];
}

// Keep port-specific bindings off the original game's controller badge.
// 0.2.2 provides keyboard defaults. Only the newer build has om_pad.cfg.
export function editionGuide(gameSlug:string, edition:Edition, parentPlatforms?: readonly string[]):EditionGuide | undefined {
  const recipe = edition.installConfig?.playbound_installer;
  // Use the same inheritance as the edition page and launcher feed. An
  // explicit platform list always takes precedence over the parent.
  const platforms = edition.platforms?.length ? edition.platforms : parentPlatforms;
  if (gameSlug !== "soldier-of-fortune-platinum-edition" || edition.gameSlug !== gameSlug ||
      edition.slug !== "openmerc" || edition.virtual || edition.status !== "active" ||
      edition.visibility !== "public" || edition.hasControllerSupport !== true ||
      !platforms?.includes("Windows") || edition.installMethod !== "playbound_installer" ||
      recipe?.repo !== "sidreshot/openMERC" || recipe.kind !== "locate-then-zip") return;
  const version = (edition.detectedVersion || recipe.versionLabel || edition.version)?.trim()
    .match(/^(?:openmerc[ -])?v?(\d+\.\d+\.\d+)$/i)?.[1];
  if (version === "0.2.2") return {
    manual:true,
    title:"openMERC 0.2.2 · Manual controller setup",
    description:"In your controller software, map each button to the key shown. This uses openMERC’s default keyboard layout. Check any custom bindings before playing.",
    source:"https://github.com/sidreshot/openMERC/blob/v0.2.2/data/base/configs/DEFAULT_KEYS.cfg",
    rows:[
      ["Move · W A S D","Left stick"],["Look · Mouse","Right stick"],["Fire · Left mouse","RT"],
      ["Alternate fire · Right mouse","LT"],["Jump · Space","A"],["Crouch · C","B"],
      ["Reload · R","X"],["Next weapon · Wheel down","Y"],["Use · E","RB"],["Use item · H","LB"],
      ["Lean · F / G","D-pad left / right"],["Previous selection · Q","D-pad up"],["Next item · ]","D-pad down"],
    ],
  };
  if (version === "0.2.6") return {
    manual:false,
    title:"openMERC 0.2.6 · Standard Buttons",
    description:"These are the engine’s Standard Buttons settings. Choose that preset only if you want to replace your current gamepad bindings. Labels follow Xbox button positions.",
    source:"https://github.com/sidreshot/openMERC/blob/v0.2.6/data/base/menus/om_pad.cfg",
    rows:[
      ["Fire","RT"],["Alternate fire","LT"],["Jump","A"],["Crouch","B"],["Reload","X"],
      ["Next weapon","Y"],["Use","RB"],["Use item","LB"],["Lean","D-pad left / right"],
      ["Last weapon","D-pad up"],["Next item","D-pad down"],["Walk","Left stick press"],
      ["Previous weapon","Right stick press"],["Score and objectives","View"],
    ],
  };
}

// Deliver the same version-specific instructions as the web edition page.
export function launcherEditionControls(gameSlug: string, edition: Edition, parentPlatforms?: readonly string[]): GameControls | undefined {
  const guide = editionGuide(gameSlug, edition, parentPlatforms);
  if (!guide) return;
  return {
    guideMode: guide.manual ? "manual" : "native",
    schemes: [{
      scheme: "controller",
      supported: true,
      layout: guide.manual ? "Manual layout" : "Default layout",
      sourceUrl: guide.source,
      sourceLabel: guide.title,
      notes: guide.description,
      bindings: guide.rows.map(([action, input]) => ({ action, input })),
    }],
  };
}

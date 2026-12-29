import local from "./data/reviewedSaves.json";
import steam from "./data/steamSaveDefaults.json";
import type { LauncherInstall } from "./launcherInstall";

const definitions = { ...local, ...steam };
const manifest = "https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/1af726921f61ed088c74d7e01f558f85ecf749d7/data/manifest.yaml";

// Resolve after the installer, including external store fallbacks. Never create
// an installer, modify a cached seed or replace an admin's platform choices.
export function withSaveDefaults(slug: string, recipe: LauncherInstall): LauncherInstall {
  if (!recipe.enabled || !recipe.kind) return recipe;
  // https://steamcommunity.com/app/3454610/discussions/0/591772542952309122/
  if (slug === "poco") {
    if (recipe.kind !== "external" || (recipe.steamAppId && String(recipe.steamAppId) !== "3454610") ||
        recipe.url !== "https://store.steampowered.com/app/3454610/Poco/" ||
        (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes,"saves")))) return recipe;
    const rule = {
      path: { directory: { requires: "picked-world", game: "poco" },
        notice: "Windows Steam build. After saving, close Poco and link AppData/LocalLow/Micah Boursier/Poco. Only recognized save files qualify. Unsupported layouts stop backup. Recovery exports a separate folder. Keep the original." },
      verified: "Folder reported in Steam discussion 591772542952309122. Synthetic backup and recovery tests only. File names and gameplay restore unverified.",
    } as const;
    return {...recipe, fixes:{...recipe.fixes,saves:{win32:rule}}};
  }
  if (slug === "1942") {
    if (recipe.kind !== "itch-zip" || recipe.url !== "https://retrodnagames.itch.io/amiga-1942" ||
        recipe.uploadId !== "20487995" || recipe.versionLabel !== "1.0.4" ||
        recipe.fileName !== "1942_release_v1.0.4.adf" || recipe.urlMac || recipe.urlLinux ||
        (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes, "saves")))) return recipe;
    const rule = {
      path: { directory: { requires: "picked-world", game: slug },
        notice: "In 1942 v1.0.4, select END after entering your name, then close the game and choose its writable .adf. Only five scores, names and stages sync. Restore uses a matching local disk to create Recovered.adf in a new folder. Keep your original. Emulator states and redirected writes are excluded." },
      verified: "RetroDNA upload 20487995. PUAE on Linux saved a 2,400-point run on a test leaderboard. A clean disk restored through mock cloud storage matched the played disk byte for byte. Verified all five entries on reboot.",
    } as const;
    // A null catalog fixes field currently suppresses the legacy Kickstart
    // prompt. Preserve that choice even after an old client strips saves.
    const amigaKickstart = recipe.fixes === null ? "aros" : "1.3";
    return {...recipe, fixes: {amigaKickstart, ...recipe.fixes, saves: {win32:rule, darwin:rule, linux:rule}}};
  }
  if (slug === "blue-revolver-demo") {
    if (recipe.kind !== "itch-zip" || recipe.url !== "https://woofycakes.itch.io/blue-revolver-v05" ||
        recipe.uploadId !== "102019" || recipe.versionLabel !== "0.51" ||
        (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes, "saves")))) return recipe;
    const rule = {
      path: { directory: { requires: "picked-world", game: slug },
        notice: "Windows demo 0.51 only. Select %APPDATA%/blue-revolver-v05/save.lua. Only scores, initials and clear flags are backed up. Recovery exports Recovered-scores.txt. Close the demo and keep your original before copying the recovered text into save.lua." },
      verified: "Windows upload 102019, framework/savegame.lua and game/states/highscores.lua. Synthetic round-trip tests only. In-game recovery unverified.",
    } as const;
    return {...recipe, fixes: {...recipe.fixes, saves: {win32:rule}}};
  }
  if (slug==="marble-blast" || slug==="norco-act-one" || slug==="wings-of-dawn") {
    if (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes,"saves"))) return recipe;
    const [kind,url,notice] = {
      "marble-blast":["external","https://marbleblast.com/", "Gold only. Choose marble/client/prefs.cs. Only supported HighScores and LevelTime entries are backed up. Recovery exports text. With Gold closed, keep a copy of your original and manually merge the score lines."],
      "norco-act-one":["external","https://www.gog.com/en/game/norco_act_one","Manual only. Close NORCO and select your Act One slot. The full game shares these slots. Check before every upload. Recovery exports a separate copy. Keep the original before copying back to the same slot."],
      "wings-of-dawn":["direct-7z","https://www.moddb.com/mods/wings-of-dawn/downloads/wings-of-dawn2","EX17 only. Choose your pilot.campaign.csg in data/players. Pilot profiles stay local. Rename Recovered.csg to the original filename for that pilot and campaign. Keep a copy of the original first."],
    }[slug];
    if (recipe.kind!==kind || recipe.url!==url) return recipe;
    const rule={path:{directory:{requires:"picked-world",game:slug},notice},
      verified:"Explicit selection and separate recovery tested with synthetic saves. In-game loading unverified."} as const;
    return {...recipe,fixes:{...recipe.fixes,saves:{win32:rule,...(slug==="norco-act-one"?{darwin:rule}:slug==="wings-of-dawn"?{linux:rule}:{})}}};
  }
  if (slug === "veloren" || slug === "minecraft" || slug === "gemrb" || slug === "dont-starve-together") {
    if (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes,"saves"))) return recipe;
    const url = recipe.url ?? "";
    const matches = {
      minecraft: recipe.kind === "external" && /^https:\/\/(www\.)?minecraft\.net\//i.test(url),
      veloren: recipe.kind === "direct-installer" && url.startsWith("https://gitlab.com/veloren/airshipper/"),
      gemrb: recipe.kind === "direct-zip" && url.startsWith("https://downloads.sourceforge.net/project/gemrb/"),
      "dont-starve-together": recipe.kind === "external" && String(recipe.steamAppId) === "322330",
    };
    if (!matches[slug]) return recipe;
    const notice = {
      minecraft: "Select one vanilla Java or Bedrock world containing level.dat. Use separate slots for each edition. Modded worlds and custom packs are unsupported. Close Minecraft before backup. Recovery exports a new folder for the same edition.",
      veloren: "Close Voxygen and select one local world with meta.ron, map.bin, terrain and saves/db.sqlite. Custom terrain paths and open database journals are unsupported. Online characters remain on their server. Recovery exports a new folder.",
      gemrb: "Choose one save or mpsave slot with a matching GAM and SAV pair. Close GemRB first. Recover into a new folder using the same game, campaign and mods. Keep a separate slot for each game.",
      "dont-starve-together": "Select your own local Cluster folder after closing the game and both shards. Includes Master and any Caves saves. Tokens, settings and mods stay local. Recover into a new folder and use the same mods and account.",
    }[slug];
    const rule = {path:{directory:{requires:"picked-world",game:slug},notice},
      verified:"Explicit folder selection, file allowlists and isolated recovery tested with synthetic saves. No gameplay verification."} as const;
    return {...recipe,fixes:{...recipe.fixes,saves:{win32:rule,linux:rule,darwin:rule}}};
  }
  if (slug === "castlevania-revamped" || slug === "unfortunate-spacemen") {
    if (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes, "saves"))) return recipe;
    const simon = slug === "castlevania-revamped";
    if (simon ? recipe.kind !== "direct-zip" ||
        recipe.url !== "https://archive.org/download/castlevania-revamped/Castlevania%20ReVamped%20%28Windows%29.zip"
      : recipe.kind !== "external" || (recipe.steamAppId && String(recipe.steamAppId) !== "408900") ||
        (recipe.url ? !/^(?:https:\/\/store\.steampowered\.com\/app\/408900(?:[/?#]|$)|steam:\/\/(?:run|install|rungameid)\/408900$)/i.test(recipe.url)
          : String(recipe.steamAppId) !== "408900")) return recipe;
    const notice = simon
      ? "Windows only. Link Simon0.sav, Simon1.sav, Simon2.sav or SimonRush.sav. Original saves work only on the PC that created them. Recovery exports a copy. Close the game and keep your current file before replacing it. Performance Edition UNI files are separate."
      : "Windows only. Choose PlayerProgression_<SteamID64>.sav for the active Steam account in UnfortunateSpacemen/Saved/SaveGames. Only matching Unreal saves qualify. Steam manages XP and rank. Recovery exports a separate copy. Keep your original before replacing it with the game closed.";
    const rule = { path: { directory: { requires: "picked-world" as const, game: slug }, notice },
      verified: "Windows file selection and isolated export tested with fixtures. No gameplay verification." } as const;
    return { ...recipe, fixes: { ...recipe.fixes, saves: { win32: rule } } };
  }
  const legacy = slug === "grand-theft-auto-v-legacy";
  const shock = slug === "shock-troopers";
  if (shock && (recipe.kind !== "external" ||
      !/^https:\/\/(?:www\.)?gog\.com\/(?:[a-z]{2}\/)?game\/shock_troopers\/?(?:[?#].*)?$/i.test(recipe.url ?? ""))) return recipe;
  if (slug === "freetrain" || slug === "openciv3" || legacy || shock) {
    if (recipe.fixes && (!Object.keys(recipe.fixes).length || Object.hasOwn(recipe.fixes, "saves"))) return recipe;
    const notice = shock ? "GOG Windows only. Link UserDefault.xml in %LOCALAPPDATA%/shocktro after playing. Only profiles with progress markers qualify. Recovery exports a separate copy including settings. Close the game and Galaxy and keep your original before replacing it." : legacy ? "Windows Story Mode only. Choose SGTA50000 through SGTA50015 from your GTA V profile. Recovery exports a separate file. With GTA and Rockstar closed, copy it into an unused manual slot in the original profile. Never replace an existing save or backup." : "Choose your saved world in Library > Cloud Saves. PlayBound backs up only the file linked to the active slot. Restore creates a separate copy. Only open saves you trust.";
    const rule = {path:{directory:{requires:"picked-world" as const,game:slug as "shock-troopers" | "freetrain" | "openciv3" | "grand-theft-auto-v-legacy"}, notice},
      verified: legacy ? "Legacy Windows profile path and slot name checks with isolated export tests. No gameplay verification." : "Native file selection with format checks and isolated restore tests. No automatic folder scan."};
    const saves = slug === "freetrain" || legacy || shock ? {win32:rule} : {win32:rule,linux:rule,darwin:rule};
    return {...recipe, fixes:{...recipe.fixes, saves}};
  }
  if (!Object.hasOwn(definitions, slug)) return recipe;
  if (slug.startsWith("s-t-a-l-k-e-r-")) {
    const product = "stalker_" + slug.slice("s-t-a-l-k-e-r-".length).replaceAll("-", "_");
    const match = /^https:\/\/(?:www\.)?gog\.com\/(?:[a-z]{2}\/)?game\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(recipe.url ?? "");
    if (match?.[1] !== product) return recipe;
  }
  const { fixes } = recipe;
  if (fixes && (!Object.keys(fixes).length || Object.hasOwn(fixes, "saves"))) return recipe;
  const { files, notice, source, ...directories } = { source: manifest, ...definitions[slug as keyof typeof definitions] };
  if (slug === "the-elder-scrolls-v-skyrim-special-edition") {
    const url = recipe.url ?? "";
    const gog = /^https:\/\/(?:www\.)?gog\.com\/(?:[a-z]{2}\/)?game\/the_elder_scrolls_v_skyrim_special_edition(?:[/?#]|$)/i.test(url);
    const steamRoute = /^https:\/\/store\.steampowered\.com\/app\/489830(?:[/?#]|$)/i.test(url) || (!url && String(recipe.steamAppId) === "489830");
    if (!gog && !steamRoute) return recipe;
    if (gog) {
      directories.win32 = "%DOCUMENTS%/My Games/Skyrim Special Edition GOG/Saves";
    }
  }
  const label = directories.win32 === "%DOCUMENTS%/My Games/Skyrim Special Edition GOG/Saves" ? notice.replace("Steam", "GOG") : notice;
  const verified = source + " - Synthetic filtered snapshot and restore tested. No in-game restore test.";
  const saves = Object.fromEntries(Object.entries(directories).map(([platform, directory]) =>
    [platform, { path: { directory, files, notice: label }, verified }]));
  return { ...recipe, fixes: { ...fixes, saves } };
}

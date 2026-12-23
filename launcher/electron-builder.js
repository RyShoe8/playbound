/**
 * electron-builder.js
 *
 * Build configuration for the PlayBound Windows launcher.
 *
 * This previously lived in the "build" field of package.json. It moved here so
 * signing can be decided at build time from environment variables — static JSON
 * cannot express "sign only when credentials exist".
 *
 * ---------------------------------------------------------------------------
 * TWO WAYS THIS FILE CAN BE SILENTLY IGNORED — both produce a build that
 * "succeeds" with default settings and wrong artifact names, so check here
 * first if output looks unexpected:
 *
 *  1. THE FILENAME. electron-builder v25 searches for `electron-builder.{yml,
 *     yaml,json,json5,toml,js,cjs,ts}` — it does NOT look for the commonly
 *     seen `electron-builder.config.js`. Renaming this file breaks discovery
 *     without any warning.
 *     (app-builder-lib/out/util/config/load.js → findAndReadConfig)
 *
 *  2. A "build" KEY IN package.json. electron-builder checks package.json
 *     first and, if a "build" key exists, never looks for this file at all.
 *     Do not reintroduce it.
 *     (app-builder-lib/out/util/config/load.js → loadConfig)
 *
 * Symptom of either: the packaged exe is named after package.json "name"
 * (playbound-launcher.exe) instead of productName (PlayBound.exe).
 * ---------------------------------------------------------------------------
 *
 * Everything not related to signing is byte-for-byte what it was before, so
 * unsigned development builds produce exactly the artifacts they always did.
 *
 * See docs/windows-code-signing.md for the full signing guide.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const {
  EXTRA_SIGN_EXTS,
  resolveSigningConfig,
  reportSigningConfig,
} = require("./scripts/signing-config");

const signing = resolveSigningConfig();
// Throws when signing is required but misconfigured, so a broken production
// release fails here rather than shipping an unsigned installer.
const signingActive = reportSigningConfig(signing, { label: "signing" });

/*
 * signAndEditExecutable must stay true even for unsigned builds. That flag
 * also runs rcedit, which embeds assets/icon.ico into PlayBound.exe. When it
 * is false, Windows title-bar and taskbar keep Electron's logo.
 */
const windowsSigningOptions = signingActive
  ? {
      signAndEditExecutable: true,
      signtoolOptions: {
        ...(signing.signtoolOptions || {}),
        sign: "./scripts/custom-sign.js",
      },
      ...(signing.signAllBinaries ? { signExts: EXTRA_SIGN_EXTS } : {}),
    }
  : {
      signAndEditExecutable: true,
    };

module.exports = {
  appId: "gg.playbound.launcher",
  productName: "PlayBound",
  // Single 1024x1024 source; electron-builder derives .ico (win) and .icns
  // (mac) from it automatically, and uses it as-is for the Linux AppImage.
  // Without this, electron-builder falls back to its own default Electron
  // icon for every platform. Lives in assets/, not the conventional build/,
  // because the repo's root .gitignore excludes any "build" directory.
  icon: "assets/icon.png",
  beforePack: async () => {
    const destination = path.join(__dirname, "renderer", "library-owned");
    await fs.promises.mkdir(destination, { recursive: true });
    for (const file of ["owned.mjs", "inputDevices.mjs", "steamArt.mjs", "gameSearch.mjs", "owned.css", "shelf.css", "sync.mjs", "gameIdentity.mjs", "serverTools.mjs", "retroProfile.mjs", "worldTools.mjs", "competition.mjs", "gamingProfile.mjs", "profile.css", "preview.css", "dead-letter.webp", "northline.webp", "mindustry.svg", "factorio.svg", "valorant.svg"]) {
      await fs.promises.copyFile(path.join(__dirname, "../platform/public/library-owned", file), path.join(destination, file));
    }
  },
  files: [
    "main.js",
    "bootstrap.js",
    "preload.js",
    "catalog.js",
    "telemetry.js",
    "hardware.js",
    "utm.js",
    "openciv3Display.js",
    "holocureDisplay.js",
    "outrunDisplay.js",
    "platform/**/*",
    "services/**/*",
    "!services/fixtures/**",
    "renderer/**/*",
    "assets/**/*",
    // Disk-image artwork is used at build time only.
    "!assets/dmg-background*.png",
    /*
     * 7zip-bin ships binaries for every platform (~12 MB); a Windows build only
     * ever runs the Windows x64 one. Dropping the others keeps the installer close
     * to its previous size and avoids signing unused architectures.
     */
    "!**/node_modules/7zip-bin/{mac,linux}/**",
    "!**/node_modules/7zip-bin/win/{arm64,ia32}/**",
  ],
  /*
   * ViGEmBus and NetBird setups sit beside the app (not inside asar) so
   * PlayBound Setup can install them and the launcher can repair them later.
   */
  extraResources: [
    {
      // Taskbar pins retain their original icon path across updates.
      from: "assets/icon.ico",
      to: "icons/playbound.ico",
    },
    {
      from: "resources/vigem",
      to: "vigem",
      filter: ["**/*"],
    },
    {
      from: "resources/netbird",
      to: "netbird",
      filter: ["**/*"],
    },
    {
      from: "resources/scripts",
      to: "scripts",
      filter: ["**/*"],
    },
    {
      // First-run settings some games need (Streets of Rage Remake).
      from: "resources/game-defaults",
      to: "game-defaults",
      filter: ["**/*"],
    },
    {
      from: "resources/dgvoodoo-ms-x86",
      to: "dgvoodoo-ms-x86",
      filter: ["**/*"],
    },
  ],
  // systeminformation shells out to helpers; unpack so Windows detection works reliably.
  // assets is unpacked so Linux D-Bus/AppIndicator can read tray icons from real disk files.
  // 7zip-bin is an executable — it cannot be run from inside the asar.
  asarUnpack: [
    "**/node_modules/systeminformation/**",
    "**/node_modules/7zip-bin/**",
    "assets/**/*",
  ],
  protocols: {
    name: "PlayBound Deep Link",
    schemes: ["playbound"],
  },

  // Hard-fail the build if electron-builder cannot sign after we have committed
  // to signing. Without this, electron-builder logs a warning and happily emits
  // an unsigned installer.
  // Only force signing for Windows production builds. Mac notarization is separate
  // (CSC_LINK / APPLE_ID) and must not fail Mac DMGs when only WINDOWS_CERT_* is set.
  forceCodeSigning: (signingActive && process.platform === "win32") ||
    (process.platform === "darwin" && !!process.env.CSC_LINK),

  publish: [
    {
      provider: "generic",
      url: "https://playbound.club/api/launcher/updates/",
      channel: signingActive ? "latest" : "admin"
    },
  ],

  win: {
    target: process.env.BUILD_PORTABLE === "true" ? ["nsis", "portable"] : ["nsis"],
    artifactName: "PlayBound-Setup-${version}.${ext}",
    /*
     * An explicit multi-size .ico rather than letting electron-builder convert
     * the PNG. Its conversion emits a single 256x256 entry, which Windows then
     * downscales for the 32px taskbar and 16px window chrome — soft at best,
     * and on some surfaces it falls back instead of using it. This carries
     * exact 16/24/32/48/64/128/256 entries. Regenerate from assets/icon.png if
     * the mark changes.
     */
    icon: "assets/icon.ico",
    ...windowsSigningOptions,
  },

  nsis: {
    oneClick: false,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "PlayBound",
    artifactName: "PlayBound-Setup-${version}.${ext}",
    /*
     * Stated rather than inherited. electron-builder looks for these under
     * build/ and only then falls back to the app icon, and our icons live in
     * assets/ — every installer built before assets/icon.ico existed shipped
     * NSIS's default globe instead of our mark. The fallback works today;
     * naming the file means it cannot quietly stop working again.
     */
    installerIcon: "assets/icon.ico",
    uninstallerIcon: "assets/icon.ico",
    installerHeader: "nsis/header.bmp",
    installerSidebar: "nsis/sidebar.bmp",
    uninstallerSidebar: "nsis/sidebar.bmp",
    /** Shortcut refresh and bundled controller/network prerequisite setup. */
    include: "nsis/installer.nsh",
  },

  portable: {
    artifactName: "PlayBound-Launcher-Portable-${version}.${ext}",
  },

  mac: {
    target: [
      { target: "dmg", arch: ["universal"] },
      { target: "zip", arch: ["universal"] },
    ],
    artifactName: "PlayBound-macOS-${version}.${ext}",
    category: "public.app-category.games",
  },

  dmg: {
    title: "PlayBound",
    artifactName: "PlayBound-macOS-${version}.${ext}",
    /*
     * Branded install window: navy background with the PlayBound logo and a
     * "drag into Applications" arrow. Regenerate with
     * `node scripts/generate-installer-art.js`; the @2x file beside it is used
     * on Retina screens. Icon positions match the drop targets drawn in it.
     */
    background: "assets/dmg-background.png",
    window: { width: 660, height: 400 },
    iconSize: 100,
    iconTextSize: 12,
    contents: [
      { x: 180, y: 216, type: "file" },
      { x: 480, y: 216, type: "link", path: "/Applications" },
    ],
  },

  linux: {
    target: ["AppImage"],
    category: "Game",
    artifactName: "PlayBound-Linux-${version}.${ext}",
    synopsis: "Discover, install, update, and launch free PC games",
    desktop: {
      StartupWMClass: "PlayBound",
    },
  },
};
if (process.env.PLAYBOUND_REDESIGN !== "0" && process.env.PLAYBOUND_PREVIEW !== "1") {
  module.exports.extraMetadata = { ...module.exports.extraMetadata, playboundRedesign: true };
}
if (process.env.PLAYBOUND_PREVIEW === "1") {
  if (signingActive) throw new Error("Private previews must use --dev");
  const version = require("./package.json").version + "-preview.6";
  const artifactName = "PlayBound-Preview-Setup-" + version + ".exe";
  Object.assign(module.exports, {
    appId: "gg.playbound.preview",
    productName: "PlayBound Preview",
    executableName: "PlayBound Preview",
    extraMetadata: { playboundPreview: true, name: "playbound-preview", version },
    protocols: { name: "PlayBound Preview", schemes: ["playbound-preview"] },
    directories: { ...module.exports.directories, output: "dist/preview" },
    publish: null
  });
  Object.assign(module.exports.win, { artifactName, target: ["nsis"] });
  Object.assign(module.exports.nsis, { artifactName, shortcutName: "PlayBound Preview", allowToChangeInstallationDirectory: false });
}

/**
 * The third-party components PlayBound sets up for players, described once.
 *
 * Every prompt that asks to install one of these (first-run setup, the party
 * screen, a game that needs a runtime) reads its name, who makes it, why
 * PlayBound wants it and where to learn more from here, so the explanation and
 * the official link never drift apart between screens.
 *
 * Links are the projects' own sites. Players should be able to check what they
 * are installing somewhere PlayBound does not control.
 */

"use strict";

const COMPONENTS = Object.freeze({
  flatpak: Object.freeze({
    id: "flatpak", icon: "runtime", name: "Flatpak",
    role: "Linux game installation", maker: "The Flatpak project",
    license: "Open source", url: "https://flatpak.org/setup/", urlLabel: "flatpak.org",
  }),
  netbird: Object.freeze({
    id: "netbird",
    icon: "network",
    name: "NetBird",
    role: "Virtual LAN",
    maker: "NetBird GmbH",
    license: "Open source (BSD 3-Clause)",
    summary:
      "Connects your PC to your party's PCs over a private, encrypted network, so LAN-only and direct-connect games work over the internet like everyone is in the same room.",
    reasons: Object.freeze([
      "Lets classic LAN games find each other without port forwarding or router changes.",
      "Traffic is end-to-end encrypted with WireGuard and only reaches people in your party.",
      "PlayBound connects it when a party starts and disconnects it when you leave.",
    ]),
    footprint: "Included with PlayBound (about 22 MB). Adds a small background network service. Windows asks for administrator approval once.",
    url: "https://netbird.io",
    urlLabel: "netbird.io",
    sourceUrl: "https://github.com/netbirdio/netbird",
    macInstallUrl: "https://docs.netbird.io/get-started/install/macos",
    platforms: Object.freeze(["windows", "macos"]),
  }),
  vigem: Object.freeze({
    id: "vigem",
    icon: "controller",
    name: "ViGEmBus",
    role: "Controller support",
    maker: "Nefarius Software Solutions",
    license: "Open source (BSD 3-Clause)",
    summary:
      "A virtual gamepad driver. It lets a phone, a friend's controller over the internet, or an unusual pad show up in games as a standard Xbox controller.",
    reasons: Object.freeze([
      "Makes phone controllers and Couch Mode work in games that only understand Xbox pads.",
      "Lets remote friends join your game as Player 2, 3 or 4 with their own controller.",
      "The same driver popular controller apps such as DS4Windows rely on.",
    ]),
    footprint: "Included with PlayBound (about 6 MB). Adds a signed Windows driver. Windows asks for administrator approval once.",
    url: "https://github.com/nefarius/ViGEmBus",
    urlLabel: "github.com/nefarius/ViGEmBus",
    sourceUrl: "https://github.com/nefarius/ViGEmBus",
    platforms: Object.freeze(["windows"]),
  }),
  java: Object.freeze({
    id: "java",
    icon: "runtime",
    name: "Eclipse Temurin Java 17",
    role: "Game runtime",
    maker: "Eclipse Adoptium",
    license: "Open source (GPLv2 with Classpath Exception)",
    url: "https://adoptium.net",
    urlLabel: "adoptium.net",
  }),
  dotnet: Object.freeze({
    id: "dotnet",
    icon: "runtime",
    name: "Microsoft .NET Desktop Runtime",
    role: "Game runtime",
    maker: "Microsoft",
    license: "Free, open source (MIT)",
    url: "https://dotnet.microsoft.com",
    urlLabel: "dotnet.microsoft.com",
  }),
  dosbox: Object.freeze({
    id: "dosbox",
    icon: "runtime",
    name: "DOSBox Staging",
    role: "DOS emulator",
    maker: "The DOSBox Staging team",
    license: "Open source (GPLv2)",
    url: "https://www.dosbox-staging.org",
    urlLabel: "dosbox-staging.org",
  }),
  retroarch: Object.freeze({
    id: "retroarch",
    icon: "runtime",
    name: "RetroArch",
    role: "Emulator frontend",
    maker: "Libretro",
    license: "Open source (GPLv3)",
    url: "https://www.retroarch.com",
    urlLabel: "retroarch.com",
  }),
  steamcmd: Object.freeze({
    id: "steamcmd",
    icon: "runtime",
    name: "SteamCMD",
    role: "Download tool",
    maker: "Valve",
    license: "Free from Valve",
    url: "https://developer.valvesoftware.com/wiki/SteamCMD",
    urlLabel: "developer.valvesoftware.com",
  }),
});

/** Map the names managed-runtime callers already pass to a component id. */
const RUNTIME_NAME_TO_ID = Object.freeze({
  "Microsoft .NET Desktop Runtime": "dotnet",
  "DOSBox Staging": "dosbox",
  RetroArch: "retroarch",
  SteamCMD: "steamcmd",
  Java: "java",
});

function setupComponent(id) {
  return COMPONENTS[id] || null;
}

function componentForRuntimeName(name) {
  const id = RUNTIME_NAME_TO_ID[String(name || "").trim()];
  return id ? COMPONENTS[id] : null;
}

/**
 * The small, serialisable slice of a component a prompt needs.
 * Prompts carry plain data over IPC; frozen objects with extra fields do not
 * need to cross.
 */
function promptComponent(id) {
  const c = setupComponent(id);
  if (!c) return null;
  return {
    id: c.id,
    icon: c.icon,
    name: c.name,
    role: c.role,
    maker: c.maker,
    license: c.license,
    url: c.url,
    urlLabel: c.urlLabel,
  };
}

/** Components first-run setup offers on this OS, in display order. */
function firstRunComponents(os) {
  return ["vigem", "netbird"]
    .map((id) => COMPONENTS[id])
    .filter((c) => c.platforms.includes(os))
    .map((c) => ({
      ...promptComponent(c.id),
      summary: c.summary,
      reasons: [...c.reasons],
      footprint: os === "macos" && c.id === "netbird"
        ? "Download from NetBird's site. Its installer adds a small network service and macOS asks for your password once."
        : c.footprint,
      sourceUrl: c.sourceUrl,
      // macOS has no bundled NetBird installer: setup opens NetBird's own guide.
      installUrl: os === "macos" ? c.macInstallUrl || null : null,
    }));
}

module.exports = {
  COMPONENTS,
  setupComponent,
  componentForRuntimeName,
  promptComponent,
  firstRunComponents,
};

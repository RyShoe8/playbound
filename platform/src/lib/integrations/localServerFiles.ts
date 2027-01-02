// Operator-side prerequisite checks. A match never populates the agent's
// startup report or changes server, publication, rental or licensing status.
type Kind = "windows" | "linux" | "pk3" | "data";
type Need = { kind: Kind; path: string };
type Profile = { folder: string; needs: Need[]; next: string; windowsServer?: Need };
const windows = (path: string): Need => ({ kind: "windows", path });
const linux = (path: string): Need => ({ kind: "linux", path });
const data = (path: string): Need => ({ kind: "data", path });
const pk3 = (path: string): Need => ({ kind: "pk3", path });
const packs = (stem: string, count: number) =>
  Array.from({ length: count }, (_, i) => pk3(stem + i + ".pk3"));

// Match the selected install root, never recursively combine partial games,
// editions or backup folders into one "complete" result.
const profiles = new Map<string, Profile>([
  ["dayz", {
    folder: "DayZ Server folder (Steam tool 223350)",
    windowsServer: windows("DayZServer_x64.exe"),
    needs: [linux("DayZServer"), data("mpmissions/dayzOffline.chernarusplus/init.c"),
      data("mpmissions/dayzOffline.chernarusplus/db/types.xml")],
    next: "Verify the Steam build, then run the private Chernarus startup and player queries.",
  }],
  ["freelancer", {
    folder: "Freelancer folder containing EXE and DATA",
    needs: [windows("EXE/FLServer.exe"), data("EXE/freelancer.ini"), data("DATA/UNIVERSE/universe.ini")],
    next: "Start FLServer privately. Check isolated pilot saves and human player counts.",
  }],
  ["quake-iii-arena", {
    folder: "patched Quake III Arena folder containing baseq3",
    needs: packs("baseq3/pak", 9),
    next: "Test ioquake3 on q3dm1 with a player. OpenArena and Team Arena data alone are insufficient.",
  }],
  ["return-to-castle-wolfenstein", {
    folder: "Return to Castle Wolfenstein folder containing Main",
    needs: [pk3("main/mp_bin.pk3"), ...packs("main/mp_pak", 6), ...packs("main/mp_pakmaps", 7)],
    next: "Verify iortcw on mp_beach. Check the player count and settings after restart.",
  }],
  ["star-wars-jedi-knight-jedi-academy", {
    folder: "Jedi Academy GameData folder containing base",
    needs: packs("base/assets", 4),
    next: "Validate Academy multiplayer maps with OpenJK. Jedi Outcast has different data.",
  }],
  ["star-wars-dark-forces-remaster", {
    folder: "Windows Dark Forces Co-op Edition folder",
    needs: [windows("DarkForcesCoop.exe"), data("DedicatedCampaign.cfg")],
    next: "Check the separate licensed Dark Forces data and hosting rights. Start a mission and verify the roster.",
  }],
  ["starbound", {
    folder: "Starbound folder containing assets and server binaries",
    windowsServer: windows("win64/starbound_server.exe"),
    needs: [data("assets/packed.pak"), linux("linux/starbound_server")],
    next: "Start a private universe. Test a TCP connection, then save, restart and restore.",
  }],
  ["stardew-valley", {
    folder: "Windows Stardew Valley game folder",
    needs: [windows("Stardew Valley.exe"), data("Stardew Valley.dll")],
    next: "This is the game client. Managed farms still need an approved headless setup and a save recovery test.",
  }],
  ["staxel", {
    folder: "Windows Staxel folder containing bin",
    needs: [windows("bin/Staxel.Server.exe")],
    next: "Run a private world, compare players with the roster and check world recovery.",
  }],
  ["swat-4-gold-edition", {
    folder: "SWAT 4 base game folder containing Content",
    needs: [windows("Content/System/Swat4DedicatedServer.exe"), windows("Content/System/Swat4.exe")],
    next: "Verify SWAT 4 version 1.1, mode limits and player queries. Test the expansion separately.",
  }],
]);

export function serverFileProfile(slug: string, os: "linux" | "windows" = "linux") {
  const profile = profiles.get(slug);
  const win = profile?.windowsServer;
  if (profile && win && os === "windows") return {
    ...profile, needs: profile.needs.map(file => file.kind === "linux" ? win : file),
    next: "Windows server files found. The Linux worker needs its own server binary and private startup test.",
  };
  return profile;
}

export type LocalFile = Pick<Blob, "size" | "slice">;
export type ReadLocal = (path: string) => Promise<LocalFile | null>;

async function matches(file: LocalFile, kind: Kind) {
  if (!file.size) return false;
  if (kind === "data") return true;
  const signature = kind === "pk3" ? [80, 75, 3, 4] : kind === "linux" ? [127, 69, 76, 70] : [77, 90];
  if (file.size < 64) return false;
  const bytes = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
  return signature.every((byte, index) => bytes[index] === byte);
}

export async function checkServerFiles(profile: Profile, read: ReadLocal) {
  const missing: string[] = [];
  const invalid: string[] = [];
  for (const { kind, path } of profile.needs) {
    const file = await read(path);
    if (!file) missing.push(path);
    else if (!await matches(file, kind)) invalid.push(path);
  }
  return { missing, invalid };
}

import Link from "next/link";
import { hostGames, machineGames, machineId } from "@/lib/dedicatedHosting/hostGames";
import { machinePackage } from "@/lib/dedicatedHosting/planner.js";
import type { PlannerData, Workload } from "@/lib/dedicatedHosting/plannerData";
import {
  getServerSettingProfile,
  CONTROL_FEATURE_LABELS,
} from "@/lib/serverControl/settings";
import { profileRecipeSlug } from "@/lib/communityHosting/profileRecipe";
import { hasWorldBackups } from "@/lib/dedicatedHosting/worldBackups";

const guides: Record<keyof typeof hostGames, string> = {
  "battlefield-1943:reborn": "Play the four Pacific maps on a Reborn server. Import your Xbox 360 game package on your Forge host. Use Direct Connect with the address shown in PlayBound.",
  "space-station-14":
    "Sign in with a Space Station 14 account, then connect directly to the private station. The first startup prepares the database. Stop the server to back up player preferences and server records. Each shift starts a new round.",
  "rimworld:rimworld-together":
    "Use the RimWorld Together mod matching server 26.8.31.1 and agree on a mod list before you connect. Back up the shared planet with the server stopped. Each player should also keep their own colony save.",
  "rollercoaster-tycoon:openrct2":
    "Start in Electric Fields by BIGAL, included with OpenRCT2 0.5.8. Players need compatible game files. Stop the server to save the park, then back it up before making big changes.",
  "0ad":
    "Choose Mainland or Alpine Lakes and set the number of players before starting. The match waits for that many players to connect. Everyone needs the same 0 A.D. release.",
  "warzone-2100":
    "Pick Clover, Miza Maze or Manhattan, then use Multiplay → Join Game → IP / Direct to join. Changing maps starts a fresh match.",
  openspades:
    "Play Capture the Flag on a generated map. Choose Classicgen or Random, then share the address and port directly. The server stays off the public list.",
  "sonic-robo-blast-2-kart":
    "Start a race with SRB2Kart 1.6. Choose the opening track in My Servers and join through Multiplayer → Join Game. Changing the track restarts the race.",
  morrowind:
    "Explore Vvardenfell together with TES3MP 0.8.1. Everyone needs Morrowind, Tribunal and Bloodmoon with matching game files. Stop the server before backing up the world and player saves.",
  veloren:
    "Allow a few minutes for the world to generate. Use a matching Veloren client and sign in with your Veloren account. Stop the server before backing up or restoring characters.",
  unvanquished:
    "Choose Plat 23, Parpax or Chasm for an aliens versus humans match on Unvanquished 0.56.2. Share the address directly with your group. Changing maps restarts the match.",
  openarena:
    "Start a match with bots while your friends get ready. Ubuntu hosts can change the map mid-session and remove players. On Windows, switching maps restarts the match. Save your preferred map and player limit before trying a new setup.",
  openra:
    "Host Red Alert with OpenRA release 20250330. Pick the map and bot opponents in the lobby. Joining a different mod requires a separate server.",
  openhv:
    "Use OpenHV 20250725. Connect to the lobby to set teams, pick terrain and fill empty seats with bots.",
  "earth-2140-trilogy:opene2140":
    "Players need Earth 2140 and the OpenE2140 edition. Join with release 20261122 to choose factions and starting positions.",
  "openra:combined-arms":
    "Host Combined Arms 1.09 and choose your cross-game factions in the lobby. Allow extra time for its map list on first start.",
  "openra:ra2":
    "Choose Romanov’s Vengeance playtest 20241215 in the launcher. Connect with that edition to set up your Soviet or Allied team.",
  "openra:tiberian-dawn-hd":
    "Use Tiberian Dawn HD release 20250330 v4. Join the lobby with the HD edition to pick your map and starting resources.",
  "openra:crystallized-nexus":
    "Launch Crystallized Nexus playtest 20260820. Once everyone joins that build, choose the match settings in the lobby.",
  "red-eclipse":
    "Pick a starting map for Red Eclipse 2.0. The server uses a second port for queries. One room is available per Ubuntu machine.",
  xonotic:
    "Start a deathmatch with the Xonotic 0.8.6 client. Changing arenas restarts the match.",
  flightgear:
    "Choose your aircraft and departure airport in FlightGear. Use the assigned multiplayer address and UDP port to fly together.",
  valheim:
    "The first start downloads the server from Steam and creates a world. Join by address and enter the password shown in My Servers. Up to 10 Vikings can play. Needs 4 GB of memory.",
  palworld:
    "The first start downloads the server from Steam, which takes a while. Join by address with the Steam version. Stop the server to back up the world and its settings. Needs 8 GB of memory.",
  rust:
    "The first start downloads the server from Steam and generates a map. Connect by address from the game console. Rust’s monthly updates can start a new map. Needs 6 GB of memory.",
  "project-zomboid":
    "The first start downloads the server from Steam. Choose Join, then add the address and port with a new username and password. Everyone needs the same game build. Needs 4 GB of memory.",
  "7-days-to-die":
    "The first start downloads the server from Steam. Survive on the Navezgane map with up to 8 players. Choose Join a Game, then connect to the address. Needs 6 GB of memory.",
  satisfactory:
    "The first start downloads the server from Steam. In the game, open Server Manager and add the address and port. Sign in with the admin password shown in My Servers, then create a world. Keep that password private. Needs 8 GB of memory.",
  "ark-survival-evolved":
    "The first start downloads about 18 GB from Steam and creates a world on The Island. Join with the password shown in My Servers. Up to 8 players can join. Needs 8 GB of memory.",
  enshrouded:
    "The first start downloads the server from Steam and creates a world. Join by address and enter the password shown in My Servers. Up to 16 players can join. Needs 8 GB of memory.",
  "ark-survival-ascended":
    "The first start downloads the server from Steam and creates a world on The Island, which takes a while. Join with the password shown in My Servers. Up to 16 players can join. Needs 16 GB of memory.",
  "alien-swarm:alien-swarm-reactive-drop":
    "The first start downloads the server from Steam. Pick a mission, then connect by address from the game console. Up to 8 marines can join. Changing missions restarts the server.",
  "renegade-x":
    "The first start downloads about 8 GB from Totem Arts. Pick a map, then connect by address. Up to 16 players can join. Changing maps restarts the server. Needs 8 GB of memory.",
  firestorm:
    "The first start downloads the server from Totem Arts. Pick a map, then connect by address. Up to 16 players can join. Changing maps restarts the server. Needs 4 GB of memory.",
  barotrauma:
    "The first start downloads the server from Steam. Connect by address. Players vote on the submarine and game mode, and the round starts when they are ready.",
  "team-fortress-2:tf2-classified":
    "The first start downloads Team Fortress 2 and Classified from Steam, about 25 GB together. Players need Team Fortress 2 Classified. Pick a map, then connect by address. Changing maps restarts the server.",
  "fistful-of-frags":
    "The first start downloads the server from Steam. Pick a map, then connect by address from the game console. Up to 16 players can join. Changing maps restarts the server.",
  "no-more-room-in-hell":
    "The first start downloads the server from Steam. Pick an objective or survival map, then connect by address from the game console. Up to 8 players can join. Changing maps restarts the server.",
  "team-fortress-2":
    "The first start downloads about 14 GB from Steam. Pick a map, then connect by address from the game console. Up to 16 players can join. Changing maps restarts the server.",
  "counter-strike-source":
    "The first start downloads the server from Steam. Pick a map, then connect by address from the game console. Up to 16 players can join. Changing maps restarts the server.",
  "counter-strike-2":
    "Needs a free Steam game server token. My Servers shows where to get it, step by step. The first start downloads more than 70 GB from Steam. Pick a map, then connect by address from the game console. Up to 16 players can join. Changing maps restarts the server. Needs 4 GB of memory.",
  unturned:
    "Needs a free Steam game server token. My Servers shows where to get it, step by step. The first start downloads the server from Steam. Pick a map, then join by address and port. Up to 16 players can join. Each map keeps its own world.",
  "dont-starve-together":
    "Needs a free Klei server token. My Servers shows where to get it, step by step. The first start downloads the server from Steam and creates a world. Look for the server’s name under Browse Games. Up to 8 players can join.",
  "unfortunate-spacemen":
    "Needs a free Steam game server token. My Servers shows where to get it, step by step. The first start downloads the server from Steam. Look for the server’s name in the server list. Up to 16 players can join. Needs 4 GB of memory.",
  "aneurism-iv":
    "Needs a free Steam game server token and your Steam ID. My Servers shows where to get it, step by step. The first start downloads the server from Steam. Friends find it by name in the server list, so you don’t open any ports. It can’t run at the same time as Team Fortress 2 on one machine. Needs 8 GB of memory.",
  "core-keeper":
    "The first start downloads the server from Steam and creates a world. Choose Join Game Via IP, then enter the address, port and the password shown in My Servers. Up to 8 players can join. Needs 4 GB of memory.",
  necesse:
    "The first start downloads the server from Steam and creates a world. In Multiplayer, add the address and port. Stop the server to save the world before backing it up.",
  factorio:
    "Use the matching base game version without expansion mods. In Multiplayer, choose Connect to address. The server verifies player accounts.",
  terraria:
    "The first start creates a small Classic world. In Multiplayer, choose Join via IP and enter the address and port separately.",
  hypersomnia:
    "Select a bundled arena, then use the matching desktop client to connect directly.",
  "hurry-curry":
    "Open Play, choose Connect and paste the server address. Players vote on maps in the lobby.",
  assaultcube:
    "Join by address for an AssaultCube 1.3 match. One room per machine keeps its adjacent discovery and query ports separate from other matches.",
  supertuxkart:
    "Create a race lobby for up to eight drivers. Pick tracks, karts and race rules together in the game.",
  "battle-for-wesnoth":
    "Connect using a Wesnoth 1.18 client. Create a match in the lobby, pick a scenario and assign sides there.",
  ysoccer:
    "Use the PlayBound online edition. Join the lobby on the same TCP and UDP port, then choose teams in the game.",
  mindustry:
    "Use a matching Mindustry build (160.8). Start a survival map, build a base and defend your core. Stop the server before backing up the sector. Starting that room again loads its last save.",
  hedgewars:
    "Connect to the lobby and create your match in Hedgewars. Choose teams, weapons, rules and terrain there. You can stop or restart the lobby from PlayBound.",
  freeciv:
    "Use a compatible Freeciv 3.1 client. The first server uses TCP 5556. Stop the server to save the game before backing up or restoring it.",
  bzflag:
    "Start a random free-for-all arena for 2–16 players. Allow both TCP and UDP on the server port. Restart to generate another battlefield.",
  openttd:
    "Use an OpenTTD client matching the server version (13.4 on Ubuntu 24.04). Each server number runs its own transport network. Stop the server to save your progress, then back up the save before making changes. Restore while stopped and start the same server number to resume.",
  "teeworlds:ddnet":
    "Choose a race map and connect with DDNet. Switching maps restarts the room and disconnects players. This server is separate from standard Teeworlds.",
  teeworlds:
    "Pick one of seven deathmatch maps. Switching maps restarts the server, so finish the round first. Save the map and player limit together to bring back your usual setup next time.",
  luanti:
    "Each server number has its own Minetest Game world. Use the same number to return to your build. Stop the game before saving a local snapshot of the world and player data. Restoring keeps your current player limit. Deleting the machine also deletes local snapshots.",
};
function MachineGuide({
  item,
  software,
}: {
  item: Workload;
  software?: PlannerData["software"];
}) {
  const key = machineId(item.edition ? item.slug + ":" + item.edition : item.slug);
  if (!Object.hasOwn(machineGames, key)) return null;
  const slug = key as keyof typeof machineGames;
  const game = machineGames[slug];
  const ubuntu = machinePackage(item, { os: "ubuntu" }, true);
  const windows = machinePackage(item, { os: "windows" }, true);
  const orbit = Boolean(software?.orbit && ubuntu && !ubuntu.files);
  const guide = Object.hasOwn(guides, slug) ? guides[slug as keyof typeof guides] : null;
  const rooms = "rooms" in game ? game.rooms : 10;
  const protocol =
    "tcp" in game && game.tcp
      ? "TCP"
      : "both" in game && game.both
        ? "TCP + UDP"
        : "UDP";
  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer font-semibold">
        {software?.forge && orbit
          ? "Forge & Orbit"
          : software?.forge
            ? "Forge"
            : orbit
              ? "Orbit"
              : ubuntu?.files ? "Forge · Private testing" : "Forge & Orbit · Private testing"}
      </summary>
      <div className="mt-3 space-y-3">
        {guide && <p>{guide}</p>}
        {ubuntu?.files && "ubuntuImport" in game && <p>{game.ubuntuImport}</p>}
        <p>
          Ubuntu 24.04 · {rooms === 1 ? "One server" : `Up to ${rooms} servers`} ·{" "}
          {protocol}{" "}
          {game.port}
          {rooms === 1 ? "" : "–" + (game.port + rooms - 1)}
        </p>
        {windows?.files && "ownerFolder" in game && (
          <p>Windows · Import your {game.ownerFolder} files on Forge and run the local check before starting a room.</p>
        )}
        {windows && !windows.files && (
          <p>
            Windows · One server · {protocol}{" "}
            {slug === "openarena" ? 27969 : "windowsPort" in game ? game.windowsPort : game.port} on Forge
          </p>
        )}
        <p>
          {"lobby" in game
            ? "Players manage match size in the game."
            : "Choose up to " +
              ("max" in game ? game.max : 16) +
              " players per server."}{" "}
          Your machine’s resources determine how many can run together.
        </p>
        <p>
          In My Servers, choose {game.title}, check status and start the game.
          Select Start a party to share the address. Friends need network
          access.{orbit && " On Orbit, review their requests under Game access for friends."}
        </p>
        <Link href="/hosting/servers" className="text-primary underline">
          Open My Servers
        </Link>
      </div>
    </details>
  );
}

export function HostingEditions({
  profiles,
  planner,
}: {
  profiles: Workload[];
  planner: PlannerData;
}) {
  if (!profiles.length) return null;
  return (
    <section aria-label="Server editions" className="space-y-3">
      <h2 className="text-2xl font-bold">
        {profiles.length === 1 ? "Server details" : "Choose your edition"}
      </h2>
      <p className="text-muted-foreground">
        Everyone joining needs the matching game and edition. Your hosting
        subscription covers the server.
      </p>
      <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))]">
        {profiles.map((item) => {
          const profile = getServerSettingProfile(
            item.slug,
            item.edition || undefined,
          );
          const recipe = profileRecipeSlug({
            gameSlug: item.slug,
            editionSlug: item.edition || null,
            recipeSlug: item.recipe,
          });
          const controls = [
            ...new Set(
              (profile?.settings ?? [])
                .map((s) => s.feature)
                .filter(
                  (f): f is NonNullable<typeof f> =>
                    Boolean(f) && f !== "slots",
                ),
            ),
          ].map((f) => CONTROL_FEATURE_LABELS[f]);
          const options = planner.plans
            .flatMap((plan) => {
              const sizes = plan.sizes[item.key] || [];
              if (!sizes.length) return [];
              const packages = plan.packages.filter(
                (p) => p.price > 0 && p.slots >= sizes[0],
              );
              if (!packages.length) return [];
              const max = Math.max(...packages.map((p) => p.slots));
              return [
                {
                  tier: plan.tier,
                  region: plan.label,
                  min: sizes[0],
                  max: Math.max(...sizes.filter((n) => n <= max)),
                  price: Math.min(...packages.map((p) => p.price)),
                },
              ];
            })
            .sort((a, b) => a.price - b.price);
          const first = options[0];
          const sample = item.sample;
          return (
            <article
              key={item.key}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-sm"
            >
              <h3 className="text-lg font-semibold">{item.name}</h3>
              {first ? (
                <>
                  <p>
                    Arena <span className="capitalize">{first.tier}</span> ·
                    from ${(first.price / 100).toFixed(2)}/month
                  </p>
                  <p>
                    {first.min === first.max
                      ? first.min
                      : first.min + "–" + first.max}{" "}
                    slots in {first.region} on this tier.{" "}
                    {item.uncapped
                      ? "Slots reserve resources. This game has no enforced player cap and stops after 30 empty minutes."
                      : "Available sizes depend on your remaining slots."}
                  </p>
                  <details>
                    <summary className="cursor-pointer text-primary">
                      Management and saves
                    </summary>
                    <ul className="mt-2 list-disc space-y-1 pl-4">
                      {controls.length > 0 && (
                        <li>Settings · {controls.join(", ")}</li>
                      )}
                      {profile?.maps && (
                        <li>
                          {profile.maps.rotation
                            ? "Change maps and set a rotation"
                            : "Change maps"}
                        </li>
                      )}
                      {profile?.controlChannel && (
                        <li>Live commands from My Servers</li>
                      )}
                      <li>
                        {hasWorldBackups(recipe)
                          ? "Back up and restore game data."
                          : "Configuration restore points only. Keep separate copies of any game saves."}
                      </li>
                    </ul>
                  </details>
                </>
              ) : (
                <p>No Arena packages are currently open for this option.</p>
              )}
              <MachineGuide item={item} software={planner.software} />
              {sample && (
                <p className="text-muted-foreground">
                  {sample.stale ? "Previous baseline" : "Fleet sample"} ·{" "}
                  {sample.date} · {Math.ceil(sample.ram * 10) / 10} GiB RAM and{" "}
                  {Math.ceil(sample.cores * 100) / 100} CPU cores{" "}
                  {sample.players > 0
                    ? "through " + sample.players + " players"
                    : "while idle"}
                  .
                </p>
              )}
              <a
                className="mt-auto inline-flex min-h-11 items-center font-semibold text-primary"
                href={
                  "/hosting/" +
                  item.slug +
                  "?edition=" +
                  encodeURIComponent(item.edition) +
                  "#server-planner"
                }
              >
                Plan for {item.name} →
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}

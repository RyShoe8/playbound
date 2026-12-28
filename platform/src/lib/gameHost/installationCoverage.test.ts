import { expect, it } from "vitest";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { INSTALLATION_UPDATE_KEYS } from "./installationKeys";
import { buildInstallationCoverage } from "./installationCoverage";
import { DEDICATED_ONLY_GAMES, HOSTABLE_GAMES } from "./catalog";

const source = (relative: string) => fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
it("every admin update target is wired to the agent, root scanner, and exact sudo command", () => {
  const targets = source("../../../game-host/installationTargets.js");
  const scanner = source("../../../game-host/playbound-update-scan");
  const sudo = source("../../../game-host/install-update-scanner.sh");
  for (const key of INSTALLATION_UPDATE_KEYS) {
    expect(targets).toMatch(new RegExp(`(?:"${key}"|${key}): \\{\\s*name:`));
    expect(scanner).toContain(`"${key}":`);
    expect(sudo).toContain(`/usr/local/sbin/playbound-update-scan ${key}`);
  }
  const appIds = [...targets.matchAll(/appId: (\d+)/g)].map((match) => match[1]);
  const archiveTargets = [...targets.matchAll(/strategy: "(?:github-(?:jar|appimage|native-binaries)|signed-appimage|official-headless-archive|official-linux-zip|reviewed-distro-native|reviewed-dotnet-source|reviewed-cmake-source|reviewed-native-zip|reviewed-etlegacy-package|reviewed-openmohaa-package|reviewed-unvanquished-package|reviewed-component|paired-runtime|coordinated-open-fortress|reviewed-hx-package|reviewed-java|reviewed-rust-source)"/g)];
  expect(appIds.length + archiveTargets.length).toBe(INSTALLATION_UPDATE_KEYS.length);
  expect(new Set(appIds).size).toBe(appIds.length);
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/steamInstallationUpdate.js"');
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/nativeArchive.py"');
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/factorioArchive.py"');
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/terrariaArchive.py"');
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/terraria1458.json"');
  for (const file of ["nativePackageProfiles.json", "packageNativeArchive.py", "xonoticUpdates.js", "xonoticArchive.py", "xonotic086.json"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  for (const file of ["reviewedComponentProfiles.json", "reviewedComponentUpdates.js", "reviewedComponentArchive.py"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  for (const file of ["pairedRuntimeProfiles.json", "pairedRuntimeUpdates.js", "pairedRuntimeArchive.py", "pairedRuntimeEnroll.js"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  for (const file of ["reviewedJavaProfiles.json", "reviewedJavaUpdates.js", "reviewedJavaArchive.py"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  for (const file of ["hurryUpdates.js", "sourceRuntimeBuilds.json", "reviewedHostedSourceBuild.py", "trackmaniaRuntime.js"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  expect(source("../../../game-host/install.sh")).toContain("7zip python3");
  expect(source("../../../game-host/install.sh")).toContain('bash "$AGENT_SRC/install-package-native.sh"');
  const promotion = source("../../../game-host/install-package-native.sh");
  for (const key of ["bzflag", "hedgewars", "openttd", "luanti", "battle-for-wesnoth", "teeworlds", "supertuxkart", "openarena", "0ad"]) expect(promotion).toContain(`promote-package-native.py ${key} *`);
  expect(source("../../../game-host/tools/install-customer-runtime.sh")).toContain('"$source_dir/customer-native-engine.py"');
  expect(promotion).not.toMatch(/NOPASSWD:.*(?:apt|dpkg|bash|sh )/);
  for (const file of ["rimworldSourceBuild.py", "rimworldBuild.json", "rimworldPackages.lock.json", "reviewedSourceArchive.py", "fgmsSourceBuild.py", "fgmsBuild.json"]) expect(source("../../../game-host/install.sh")).toContain(`"$AGENT_SRC/${file}"`);
  expect(source("../../../game-host/install.sh")).toContain('"$AGENT_SRC/rimworld/PlayBoundBridge.cs"');
});

it("covers every offered base recipe and fails closed when an agent lacks a handler", () => {
  const rows = buildInstallationCoverage({ targets: [], jobs: [] });
  for (const slug of Object.keys({ ...HOSTABLE_GAMES, ...DEDICATED_ONLY_GAMES })) {
    expect(rows.find((row) => row.id === (slug === "open-fortress" ? "team-fortress-2:open-fortress" : slug)), slug).toBeDefined();
  }
  expect(rows.find((row) => row.id === "unturned")).toMatchObject({ category: "review" });
  expect(rows.find((row) => row.id === "unturned")?.reason).toContain("agent does not expose");
});

it("classifies all current agent recipes without mistaking inherited object keys for games", () => {
  const recipeSource = source("../../../game-host/recipes.js") + source("../../../game-host/dedicatedRecipes.js");
  const slugs = [...recipeSource.matchAll(/^\s{2,6}(?:"([a-z0-9-]+)"|([a-z0-9]+)): \{/gm)].map((match) => match[1] || match[2]);
  // Only actual recipe declarations have a port range; other configuration
  // maps in these files are deliberately excluded from the inventory.
  const recipeSlugs = slugs.filter((slug) => new RegExp(`(?:"${slug}"|${slug}): \\{\\s*(?://[^\\n]*\\n\\s*)*portStart:`).test(recipeSource));
  const rows = buildInstallationCoverage({ targets: INSTALLATION_UPDATE_KEYS.map((key) => ({ key, name: key, installed: true, rollbackAvailable: false })), jobs: [], gameSlugs: [...recipeSlugs, "constructor"] });
  for (const slug of recipeSlugs) {
    const normalized = slug === "minecraft-java" ? "minecraft:java" : slug === "minecraft-bedrock" ? "minecraft:bedrock"
      : slug === "0-ad" ? "0ad" : slug === "open-fortress" ? "team-fortress-2:open-fortress" : slug;
    const matches = rows.filter((row) => row.id === normalized);
    expect(matches, slug).toHaveLength(1);
    // Staging recipes appear in the inventory without granting update or rollback actions.
    if (normalized === "enshrouded" || normalized === "minecraft:bedrock") {
      expect(matches[0].category, slug).toBe("review");
      expect(matches[0].installationKey, slug).toBeUndefined();
    } else {
      expect(matches[0].category, slug).not.toBe("review");
    }
  }
  expect(rows.find((row) => row.id === "constructor")).toMatchObject({ name: "Constructor", category: "review" });
});

it("explains missing installations without making a game eligible or inventing an updater", () => {
  const rows = buildInstallationCoverage({targets:[],jobs:[],gameSlugs:["dayz","freelancer"]});
  for(const [slug, requirement] of [["freelancer","FLServer"],["dayz","223350"],["swat-4-gold-edition","licensed"],
    ["star-wars-jedi-knight-jedi-academy","assets0.pk3"],["project-reality-bf2","license"]]){
    const matches=rows.filter(row=>row.id===slug);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({category:"review",reason:expect.stringContaining(requirement)});
    expect(matches[0].installationKey).toBeUndefined();
  }
});

it("never silently omits an agent-only recipe or creates an action for it", () => {
  const rows = buildInstallationCoverage({ targets: [], jobs: [], gameSlugs: ["aneurism-iv", "future-game", "cs2", "0-ad", "0ad"] });
  expect(rows.find((row) => row.id === "aneurism-iv")).toMatchObject({ name: "ANEURISM IV", category: "review" });
  expect(rows.find((row) => row.id === "future-game")).toMatchObject({ category: "review" });
  expect(rows.find((row) => row.id === "future-game")?.installationKey).toBeUndefined();
  expect(rows.filter((row) => row.id === "0ad")).toHaveLength(1);
  expect(rows.some((row) => row.id === "cs2")).toBe(false);
});

it("shows Combined Arms once and never offers its action before the agent exposes it", () => {
  const missing = buildInstallationCoverage({targets: [], jobs: []}).find((row) => row.id === "openra:combined-arms");
  expect(missing).toMatchObject({category: "review", installationKey: undefined});
  const rows = buildInstallationCoverage({targets: [{key: "combined-arms", name: "Combined Arms", installed: true, rollbackAvailable: false}], jobs: []});
  expect(rows.filter((row) => row.installationKey === "combined-arms")).toHaveLength(1);
  expect(rows.find((row) => row.id === "openra:combined-arms")).toMatchObject({category: "supported"});
});

it("keeps separate edition updates pending instead of inheriting base-depot support", () => {
  const rows = buildInstallationCoverage({ targets: INSTALLATION_UPDATE_KEYS.map((key) => ({ key, name: key, installed: true, rollbackAvailable: false })), jobs: [] });
  expect(rows.filter((row) => row.category === "supported")).toHaveLength(INSTALLATION_UPDATE_KEYS.length);
  expect(rows.find((row) => row.id === "team-fortress-2:open-fortress")).toMatchObject({ category: "supported", installationKey: "open-fortress" });
  expect(buildInstallationCoverage({ targets: [], jobs: [] }).find(row => row.id === "team-fortress-2:open-fortress")?.installationKey).toBeUndefined();
  expect(rows.find((row) => row.id === "openra:combined-arms")).toMatchObject({ category: "supported", installationKey: "combined-arms" });
  expect(rows.find(row=>row.id==="openra:ra2")).toMatchObject({category:"supported",installationKey:"romanovs-vengeance"});
  expect(rows.find(row=>row.id==="openra:tiberian-dawn-hd")).toMatchObject({category:"supported",installationKey:"tiberian-dawn-hd"});
  expect(rows.find(row=>row.id==="openra:crystallized-nexus")).toMatchObject({category:"supported",installationKey:"crystallized-nexus"});
  expect(rows.find((row) => row.id === "freedoom")).toMatchObject({category: "supported", installationKey: "freedoom"});
  expect(rows.find((row) => row.id === "rimworld-together")).toMatchObject({ category: "supported", installationKey: "rimworld-together" });
  expect(rows.find((row) => row.id === "freeciv")).toMatchObject({ category: "supported", installationKey: "freeciv" });
  expect(rows.find((row) => row.id === "flightgear")).toMatchObject({ category: "supported", installationKey: "flightgear" });
});

it("shows pending server editions without exposing install or rollback actions", () => {
  const rows = buildInstallationCoverage({ targets: [], jobs: [] });
  for (const id of ["minecraft:java", "minecraft:bedrock", "grand-theft-auto-v:fivem", "enshrouded", "ark-survival-ascended",
    "star-wars-dark-forces-remaster:co-op-edition", "arma-3:cold-war-rearmed-iii"]) {
    const matches = rows.filter((row) => row.id === id);
    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe("review");
    expect(matches[0].installationKey).toBeUndefined();
  }
});

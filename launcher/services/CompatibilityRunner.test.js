const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const os = require("os");
const {
  detectAvailableRunners,
  resolveDefaultRunner,
  getGamePrefixDirectory,
  buildRunnerLaunchSpec,
  requiresCompatibilityRunner,
} = require("./CompatibilityRunner");

test("requiresCompatibilityRunner", (t) => {
  if (process.platform === "win32") {
    assert.equal(requiresCompatibilityRunner("game.exe"), false);
    assert.equal(requiresCompatibilityRunner("game.jar"), false);
  } else {
    assert.equal(requiresCompatibilityRunner("game.exe"), true);
    assert.equal(requiresCompatibilityRunner("game.EXE"), true);
    assert.equal(requiresCompatibilityRunner("game.msi"), true);
    assert.equal(requiresCompatibilityRunner("game.jar"), false);
    assert.equal(requiresCompatibilityRunner("game.app"), false);
    assert.equal(requiresCompatibilityRunner("game"), false);
  }
});

test("getGamePrefixDirectory creates isolated prefix", () => {
  const tmpRoot = path.join(os.tmpdir(), "playbound-test-" + Date.now());
  try {
    const pfx = getGamePrefixDirectory("freelancer", tmpRoot);
    assert.match(pfx, /prefixes[/\\]freelancer$/);
    assert.equal(fs.existsSync(pfx), true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("buildRunnerLaunchSpec builds Proton launch command and env", () => {
  const fakeProton = {
    id: "steam-proton-9.0",
    name: "Steam Proton 9.0",
    type: "proton",
    binaryPath: "/opt/steam/proton",
    steamPath: "/opt/steam",
  };

  const spec = buildRunnerLaunchSpec("/games/freelancer/Freelancer.exe", ["-connect", "127.0.0.1"], {
    gameSlug: "freelancer",
    runner: fakeProton,
  });

  assert.equal(spec.command, "/opt/steam/proton");
  assert.deepEqual(spec.args, ["run", "/games/freelancer/Freelancer.exe", "-connect", "127.0.0.1"]);
  assert.equal(spec.env.STEAM_COMPAT_CLIENT_INSTALL_PATH, "/opt/steam");
  assert.match(spec.env.STEAM_COMPAT_DATA_PATH, /prefixes[/\\]freelancer$/);
});

test("buildRunnerLaunchSpec builds Wine / CrossOver launch command and env", () => {
  const fakeWine = {
    id: "system-wine64",
    name: "System WINE64",
    type: "wine",
    binaryPath: "/usr/bin/wine64",
  };

  const spec = buildRunnerLaunchSpec("/games/mmu/MegaManUnlimited.exe", [], {
    gameSlug: "mega-man-unlimited",
    runner: fakeWine,
  });

  assert.equal(spec.command, "/usr/bin/wine64");
  assert.deepEqual(spec.args, ["/games/mmu/MegaManUnlimited.exe"]);
  assert.match(spec.env.WINEPREFIX, /prefixes[/\\]mega-man-unlimited$/);
  assert.equal(spec.env.WINEDEBUG, "-all");
});

test("resolveDefaultRunner returns proton on Linux if available", () => {
  const fakeRunners = [
    { id: "system-wine", name: "Wine", type: "wine", binaryPath: "/usr/bin/wine" },
    { id: "steam-proton-9.0", name: "Steam Proton 9.0", type: "proton", binaryPath: "/proton" },
  ];

  if (process.platform === "linux") {
    const selected = resolveDefaultRunner(fakeRunners);
    assert.equal(selected.type, "proton");
  }
});

test("catalog runtime preference is platform-specific and explicit player selection wins", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-presets-"));
  const wine = { id: "wine", type: "wine", binaryPath: "/wine" };
  const crossover = { id: "crossover", type: "crossover", binaryPath: "/crossover" };
  const options = {
    appDataPath: root, gameSlug: "sample", platform: "darwin",
    availableRunners: [wine, crossover],
    fixes: { compatibility: { darwin: { preferredRunners: ["crossover", "wine"] } } },
    env: { WINEDEBUG: "+warn", WINEPREFIX: "/wrong-prefix", WINEDLLOVERRIDES: "d3d9=n,b" },
  };
  try {
    const spec = buildRunnerLaunchSpec("/games/sample.exe", [], options);
    assert.equal(spec.command, "/crossover");
    assert.equal(spec.env.WINEDEBUG, "+warn");
    assert.equal(spec.env.WINEDLLOVERRIDES, "d3d9=n,b");
    assert.equal(spec.env.WINEPREFIX, path.join(root, "prefixes", "sample"));
    assert.equal(buildRunnerLaunchSpec("/games/sample.exe", [], { ...options, runner: wine }).command, "/wine");
    assert.equal(buildRunnerLaunchSpec("/games/sample.exe", [], { ...options, availableRunners: [wine] }).command, "/wine");
    assert.equal(buildRunnerLaunchSpec("/games/sample.exe", [], { ...options, fixes: {} }).command,
      resolveDefaultRunner(options.availableRunners).binaryPath);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Proton retains catalog DXVK settings while protecting its data path", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-proton-preset-"));
  try {
    const spec = buildRunnerLaunchSpec("/game.exe", [], {
      appDataPath: root, gameSlug: "sample",
      runner: { type: "proton", binaryPath: "/proton", steamPath: "/steam" },
      env: { DXVK_HUD: "fps", STEAM_COMPAT_DATA_PATH: "/wrong-prefix" },
    });
    assert.equal(spec.env.DXVK_HUD, "fps");
    assert.equal(spec.env.STEAM_COMPAT_DATA_PATH, path.join(root, "prefixes", "sample"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

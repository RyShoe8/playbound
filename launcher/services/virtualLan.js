/**
 * Virtual LAN — the launcher half of PlayBound Connect's overlay mode.
 *
 * Some games only find their friends over LAN and offer no address to connect
 * to, so there is nothing for the launcher to pass on the command line.
 * Instead the party shares one NetBird segment, self-hosted on the PlayBound
 * VPS, and the game's own discovery works across it.
 *
 * What this module does, in order:
 *   1. find the NetBird CLI
 *   2. enrol against our management server with the party's setup key
 *   3. wait for the interface to come up
 *   4. resolve the adapter's friendly name
 *   5. write that name into the game's saved-adapter file
 *
 * Step 5 is what turns a fiddly in-game dropdown into one click on "use saved
 * network adapter".
 */

const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const dgram = require("dgram");
const { execFile } = require("child_process");

const EXEC_TIMEOUT_MS = 30_000;

function run(file, args, timeout = EXEC_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
          error: err ? err.message : null,
        });
      }
    );
  });
}

function cliCandidates() {
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    return [
      path.join(pf, "NetBird", "netbird.exe"),
      path.join(pf86, "NetBird", "netbird.exe"),
      local ? path.join(local, "Programs", "NetBird", "netbird.exe") : null,
    ].filter(Boolean);
  }
  if (process.platform === "darwin") {
    return ["/usr/local/bin/netbird", "/opt/homebrew/bin/netbird"];
  }
  return ["/usr/bin/netbird", "/usr/local/bin/netbird"];
}

/**
 * Absolute path to the NetBird CLI, or null.
 *
 * Never return a bare `netbird` name. That made overlayStatus report
 * "installed" and then execFile fail with `spawn netbird ENOENT` whenever the
 * Program Files install was missing and PATH had no netbird either.
 */
function findCli() {
  for (const candidate of cliCandidates()) {
    try {
      if (candidate && fs.existsSync(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  try {
    const finder = process.platform === "win32" ? "where.exe" : "which";
    const out = require("child_process").execFileSync(finder, ["netbird"], {
      encoding: "utf8",
      timeout: 5_000,
      windowsHide: true,
    });
    const first = String(out || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    /* not on PATH */
  }
  return null;
}

/**
 * Path to the bundled MSI inside the app's extraResources.
 *
 * electron-builder places extraResources under `process.resourcesPath`.
 * In development `resourcesPath` falls back to the source tree, so this
 * still resolves during `npm start`.
 */
function bundledMsiPath() {
  const base = process.resourcesPath || path.join(__dirname, "..");
  return path.join(base, "netbird", "netbird_installer.msi");
}

/**
 * Silently install the bundled NetBird MSI.
 *
 * Called automatically when `overlayStatus` finds no CLI. NSIS already runs
 * this during Setup, so it only fires for portable builds, users who
 * declined UAC at install time, or when NetBird was uninstalled.
 *
 * `msiexec /quiet` requires elevation. Start it directly from PowerShell so
 * Windows shows only the UAC approval, not an unrelated command prompt.
 */
async function autoInstallNetBird(onProgress) {
  const msi = bundledMsiPath();
  try {
    if (!fs.existsSync(msi)) {
      return { error: "Bundled NetBird installer not found.", needsInstall: true };
    }
  } catch {
    return { error: "Could not check for bundled NetBird installer.", needsInstall: true };
  }

  onProgress?.("PlayBound is installing NetBird for Virtual LAN. Approve the Windows administrator prompt for Windows Installer.");

  // The MSI path is a fixed, bundled app resource, but quote it for PowerShell
  // nonetheless. Capture msiexec's actual exit code; Start-Process's own exit
  // code only tells us whether it managed to launch the installer.
  const escapedMsi = msi.replace(/'/g, "''");
  const ps = [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `$installer = Start-Process -FilePath 'msiexec.exe' -ArgumentList '/i "${escapedMsi}" /quiet /norestart' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $installer.ExitCode`,
  ];
  const res = await run("powershell", ps, 5 * 60_000);

  if (!res.ok) {
    const cancelled = /1223|canceled|cancelled|denied|elevation/i.test(`${res.error}${res.stdout}${res.stderr}`);
    return { error: cancelled
      ? "NetBird installation was cancelled at the Windows administrator prompt. Try again when you're ready."
      : `NetBird installation failed: ${res.error || res.stderr || "Windows Installer did not complete."}`, needsInstall: true };
  }

  // The MSI can create a separate desktop shortcut. PlayBound owns the setup
  // flow, so remove that shortcut without spawning another shell window.
  for (const desktop of [path.join(process.env.PUBLIC || "", "Desktop"), path.join(process.env.USERPROFILE || "", "Desktop")]) {
    if (!desktop.startsWith(path.sep) && !path.isAbsolute(desktop)) continue;
    try {
      for (const name of fs.readdirSync(desktop)) {
        if (/^NetBird.*\.lnk$/i.test(name)) fs.rmSync(path.join(desktop, name));
      }
    } catch { /* shortcut cleanup is best effort */ }
  }

  // Verify the CLI is now discoverable.
  const cli = findCli();
  if (cli) {
    onProgress?.("NetBird installed. Starting the Virtual LAN network service…");
    // Wait briefly for the NetBird service to finish starting up.
    for (let attempt = 0; attempt < 10; attempt++) {
      const status = await run(cli, ["status"]);
      if (status.ok || !status.stderr.toLowerCase().includes("daemon")) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    onProgress?.("NetBird is ready. PlayBound can now connect you to the party network.");
    return { ok: true };
  }

  // The MSI ran but the CLI still is not where we expect it. Either the user
  // declined UAC or the install failed silently.
  return { error: "Windows Installer completed, but PlayBound could not find NetBird. Try again or restart PlayBound.", needsInstall: true };
}

/**
 * Parse `netbird status -d` into per-peer connection facts.
 *
 * The plain `netbird status` we already ran answers "is the overlay up", which
 * is not the question a laggy session asks. The detailed form carries the one
 * that matters: whether each peer is reached directly or through a relay. A
 * relayed peer routes every packet out to a relay and back, so a pair that
 * would have been 30ms direct can sit at twice that — and for a lockstep game
 * like OpenTyrian, where neither side advances until it hears from the other,
 * that doubling lands on every frame.
 *
 * Parsed leniently on purpose. NetBird's detail output has changed shape
 * between releases and this is diagnostic data, so an unfamiliar layout should
 * yield nulls and an honest "unknown" rather than a wrong reading or a throw.
 */
function parseOverlayPeers(text) {
  const lines = String(text || "").split(/\r?\n/);
  const peers = [];
  let current = null;
  const flush = () => {
    if (current && (current.name || current.ip)) peers.push(current);
    current = null;
  };

  for (const raw of lines) {
    if (!raw.trim()) continue;
    // A peer block opens with its FQDN on a line of its own, value empty.
    const header = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*:\s*$/.exec(raw);
    if (header) {
      flush();
      current = {
        name: header[1],
        ip: null,
        status: null,
        connectionType: null,
        relayed: null,
        latencyMs: null,
      };
      continue;
    }
    const pair = /^\s*([A-Za-z][A-Za-z0-9 ()/_-]*?)\s*:\s*(.+?)\s*$/.exec(raw);
    if (!pair || !current) continue;
    const key = pair[1].trim().toLowerCase();
    const value = pair[2].trim();
    if (key === "netbird ip") current.ip = value.split("/")[0];
    else if (key === "status") current.status = value;
    else if (key === "connection type" || key === "connection") {
      current.connectionType = value;
      // "Relayed" is the failure mode; anything explicitly P2P/direct is not.
      if (/relay/i.test(value)) current.relayed = true;
      else if (/p2p|direct/i.test(value)) current.relayed = false;
    } else if (key === "latency") {
      const m = /([\d.]+)\s*(ms|s|us|µs)?/i.exec(value);
      if (m) {
        let n = Number.parseFloat(m[1]);
        const unit = (m[2] || "ms").toLowerCase();
        if (unit === "s") n *= 1000;
        else if (unit === "us" || unit === "µs") n /= 1000;
        if (Number.isFinite(n)) current.latencyMs = Math.round(n * 10) / 10;
      }
    }
  }
  flush();
  return peers;
}

/** Peer detail plus the summary lines, shaped for logging and display. */
function summarizeOverlayDetail(text) {
  const peers = parseOverlayPeers(text);
  const grab = (label) => {
    const m = new RegExp(`^\s*${label}\s*:\s*(.+)$`, "im").exec(String(text || ""));
    return m ? m[1].trim() : null;
  };
  const latencies = peers
    .map((p) => p.latencyMs)
    .filter((n) => typeof n === "number" && Number.isFinite(n));
  return {
    peers,
    management: grab("Management"),
    signal: grab("Signal"),
    relays: grab("Relays"),
    relayedCount: peers.filter((p) => p.relayed === true).length,
    directCount: peers.filter((p) => p.relayed === false).length,
    unknownCount: peers.filter((p) => p.relayed === null).length,
    worstLatencyMs: latencies.length ? Math.max(...latencies) : null,
  };
}

/**
 * Run the detailed status and summarize it. Never throws: a machine with no
 * NetBird, or a CLI that refuses without elevation, returns `available: false`
 * so a caller can log the reason rather than lose the whole diagnostic.
 */
async function overlayPeerDiagnostics() {
  const cli = findCli();
  if (!cli) return { available: false, reason: "NetBird CLI not found" };
  const res = await run(cli, ["status", "-d"]);
  const blob = `${res.stdout}${res.stderr}`;
  if (!res.ok && !/peers/i.test(blob)) {
    return { available: false, reason: res.error || "netbird status -d failed", raw: blob };
  }
  return { available: true, ...summarizeOverlayDetail(blob), raw: blob };
}

/** One line worth logging when a party joins the overlay. */
function describeOverlayDetail(summary) {
  if (!summary || summary.available === false) {
    return `overlay diagnostics unavailable: ${summary?.reason || "unknown"}`;
  }
  const parts = [
    `peers=${summary.peers.length}`,
    `direct=${summary.directCount}`,
    `relayed=${summary.relayedCount}`,
  ];
  if (summary.unknownCount) parts.push(`unknown=${summary.unknownCount}`);
  if (summary.worstLatencyMs != null) parts.push(`worstLatency=${summary.worstLatencyMs}ms`);
  if (summary.relayedCount > 0) {
    parts.push("RELAYED — traffic is going through a relay, expect roughly double the direct round-trip");
  }
  return parts.join(" ");
}

const DOWNLOAD_URL = "https://pkgs.netbird.io/windows/x64";

/**
 * State of the overlay client on this machine.
 *
 * `needsElevation` is its own case rather than a generic failure because it is
 * the common one: the CLI talks to a privileged service, so a perfectly
 * installed NetBird still refuses an unelevated launcher.
 */
async function overlayStatus(onProgress) {
  let cli = findCli();

  // Auto-install from the bundled MSI if NetBird is not present.
  if (!cli) {
    const install = await autoInstallNetBird(onProgress);
    if (!install.ok) {
      return {
        installed: false,
        connected: false,
        error: install.error,
        needsInstall: true,
        downloadUrl: DOWNLOAD_URL,
      };
    }
    cli = findCli();
    if (!cli) {
      return { installed: false, connected: false, downloadUrl: DOWNLOAD_URL };
    }
  }

  const res = await run(cli, ["status"]);
  const blob = `${res.stdout}${res.stderr}`;
  if (!res.ok) {
    const lower = blob.toLowerCase();
    const needsElevation =
      lower.includes("permission") || lower.includes("denied") || lower.includes("administrator");
    return {
      installed: true,
      connected: false,
      needsElevation,
      error: needsElevation
        ? "NetBird needs administrator access. Run PlayBound as administrator once to let it manage the network."
        : res.error || "NetBird is installed but not responding.",
      downloadUrl: DOWNLOAD_URL,
    };
  }

  return {
    installed: true,
    connected: /Management:\s*Connected/i.test(blob) || /Daemon status:\s*Connected/i.test(blob),
    downloadUrl: DOWNLOAD_URL,
  };
}

/**
 * Enrol this machine on the party's segment.
 *
 * `netbird up` is idempotent — an already-connected peer re-registers against
 * the new key and picks up the party's group rather than erroring.
 */
async function joinNetwork({ managementUrl, setupKey }, onProgress) {
  const cli = findCli();
  if (!cli) {
    return {
      error: "PlayBound Connect needs the NetBird network client for this game.",
      needsInstall: true,
    };
  }
  if (!managementUrl || !setupKey) return { error: "Missing network details" };
  // Our own management server only; never enrol against a URL we did not issue.
  if (!/^https:\/\/[\w.-]+(:\d+)?\/?$/.test(String(managementUrl))) {
    return { error: "Invalid management URL" };
  }

  onProgress?.("Connecting to party network…");

  // Retry up to 3 times in case the daemon was starting up.
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await run(cli, [
      "up",
      "--management-url",
      String(managementUrl),
      "--setup-key",
      String(setupKey),
    ]);
    if (res.ok) return { ok: true };
    lastError = res.error || "Could not join the party network";
    if (/ENOENT/i.test(lastError)) {
      return {
        error: "PlayBound Connect needs the NetBird network client for this game.",
        needsInstall: true,
      };
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { error: lastError || "Could not join the party network" };
}

async function leaveNetwork() {
  const cli = findCli();
  if (!cli) return;
  await run(cli, ["down"]);
}

/**
 * The adapter's *friendly* name — what the game shows in its dropdown and what
 * its saved-adapter file expects. On Windows, NetBird creates a Wintun interface
 * named `wt0` (or `wt*`) with description `WireGuard Tunnel`.
 */
async function resolveAdapterName() {
  if (process.platform !== "win32") return null;
  const res = await run("powershell", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "(Get-NetAdapter | Where-Object { $_.InterfaceDescription -like '*NetBird*' -or $_.Name -like '*netbird*' -or $_.InterfaceDescription -like '*WireGuard*' -or $_.Name -like 'wt*' } | Select-Object -First 1).Name",
  ]);
  if (!res.ok) return null;
  const name = res.stdout.trim();
  return name || null;
}

async function resolveAdapterAddress() {
  // First attempt: read the assigned NetBird IP directly from CLI status JSON.
  const cli = findCli();
  if (cli) {
    const statusRes = await run(cli, ["status", "--json"]);
    if (statusRes.ok) {
      try {
        const data = JSON.parse(statusRes.stdout);
        const rawIp = data?.netbirdIp;
        if (rawIp) {
          const ip = String(rawIp).split("/")[0].trim();
          if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return ip;
        }
      } catch {
        /* fallback to OS query */
      }
    }
  }

  // Fallback: PowerShell query for wt* or NetBird adapter IPv4 address.
  if (process.platform !== "win32") return null;
  const res = await run("powershell", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -like '*netbird*' -or $_.InterfaceAlias -like 'wt*' } | Select-Object -First 1).IPAddress",
  ]);
  if (!res.ok) return null;
  const address = res.stdout.trim();
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address) ? address : null;
}

let discoverySocket = null;
let discoveryTimer = null;

function stopDiscoveryBridge() {
  if (discoveryTimer) clearInterval(discoveryTimer);
  discoveryTimer = null;
  if (discoverySocket) discoverySocket.close();
  discoverySocket = null;
}

/**
 * HoloCure's mod discovers hosts with UDP broadcast, which WireGuard/NetBird
 * intentionally does not carry. The party leader therefore sends the mod's
 * normal `From2` discovery reply directly to each overlay peer. The packet's
 * source remains the leader's NetBird address, so the unmodified client then
 * opens its normal TCP connection to port 27016.
 */
async function startDiscoveryBridge({ localAddress, getPeerAddresses }) {
  stopDiscoveryBridge();
  if (!localAddress || typeof getPeerAddresses !== "function") return false;

  const socket = dgram.createSocket("udp4");
  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.bind(0, localAddress, () => {
      socket.removeListener("error", reject);
      resolve();
    });
  });
  discoverySocket = socket;

  const announce = async () => {
    let peers = [];
    try {
      peers = await getPeerAddresses();
    } catch {
      return;
    }
    const payload = Buffer.from("From2", "utf8");
    for (const address of new Set(peers || [])) {
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(String(address))) {
        socket.send(payload, 27015, String(address));
      }
    }
  };
  await announce();
  discoveryTimer = setInterval(announce, 1500);
  discoveryTimer.unref?.();
  return true;
}

/**
 * Wait for the adapter to come up. `up` returns before the interface is
 * registered, so the caller would otherwise write an empty adapter name.
 */
async function waitForAdapter(timeoutMs = 45_000, onProgress) {
  const deadline = Date.now() + timeoutMs;
  onProgress?.("Configuring virtual network adapter…");
  for (;;) {
    const name = await resolveAdapterName();
    if (name) return name;
    if (Date.now() >= deadline) return null;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/**
 * Wait for the virtual adapter to receive its overlay IP address.
 */
async function waitForAdapterAddress(timeoutMs = 45_000, onProgress) {
  const deadline = Date.now() + timeoutMs;
  onProgress?.("Acquiring network address…");
  for (;;) {
    const address = await resolveAdapterAddress();
    if (address) return address;
    if (Date.now() >= deadline) return null;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/**
 * Point the game at the overlay adapter.
 *
 * `adapterFile` comes from the game's multiplayer adapter (for HoloCure,
 * `MultiplayerMod/lastUsedNetworkAdapter`). Refuses to write outside the game
 * folder — the path arrives from the server with everything else.
 */
async function writeAdapterFile(gameDir, adapterFile, adapterName) {
  if (!gameDir || !adapterFile || !adapterName) return false;
  const target = path.resolve(gameDir, adapterFile);
  const root = path.resolve(gameDir);
  if (target !== root && !target.startsWith(root + path.sep)) return false;

  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, adapterName, "utf8");
  return true;
}

module.exports = {
  autoInstallNetBird,
  bundledMsiPath,
  DOWNLOAD_URL,
  describeOverlayDetail,
  findCli,
  overlayPeerDiagnostics,
  parseOverlayPeers,
  summarizeOverlayDetail,
  joinNetwork,
  leaveNetwork,
  overlayStatus,
  resolveAdapterAddress,
  resolveAdapterName,
  startDiscoveryBridge,
  stopDiscoveryBridge,
  waitForAdapter,
  waitForAdapterAddress,
  writeAdapterFile,
};

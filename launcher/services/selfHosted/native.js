"use strict";
const { execFile, spawn } = require("node:child_process");
const run = require("node:util").promisify(execFile);
const fs = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");
const crypto = require("node:crypto");
const { setTimeout: wait } = require("node:timers/promises");
const forge = require("./forge");
// Only the development launcher can opt into the isolated local fixture.
const pilot = process.defaultApp && process.argv.includes("--playbound-local-host") && process.argv.includes("--native-windows");
const signed = !pilot && forge.valid(forge.release);
const root = signed
  ? path.join(process.env.LOCALAPPDATA || "", "PlayBound", "Forge")
  : "D:\\PlayBound\\SelfHosted\\NativeTest";
const exe = path.join(root, "pilot", "PlayBoundPilot.exe");
const state = path.join(process.env.LOCALAPPDATA || "", "PlayBoundNativePilot");
const session = !signed && process.argv.includes("--native-session");
const flag = path.join(state, session ? "enabled" : "service");
async function setup(operation) {
  if (!["--install", "--repair", "--remove"].includes(operation))
    throw Error("Invalid installer operation.");
  const powershell = path.join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const script = [
    "$ErrorActionPreference='Stop'",
    ...(signed
      ? [
          "$sig=Get-AuthenticodeSignature -LiteralPath $env:PB_NATIVE_AGENT",
          "if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne '" +
            forge.release.signer +
            "' -or (Get-FileHash -LiteralPath $env:PB_NATIVE_AGENT).Hash -ne '" +
            forge.release.digest +
            "'){exit 15}",
        ]
      : []),
    "$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
    "$p=Start-Process -FilePath $env:PB_NATIVE_AGENT -Verb RunAs -WindowStyle Hidden -ArgumentList @('" +
      (signed && operation === "--install" ? "--install-forge" : operation) +
      "',$sid) -Wait -PassThru",
    "exit $p.ExitCode",
  ].join(";");
  try {
    await run(
      powershell,
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { ...hidden, env: { ...process.env, PSModulePath: path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "Modules"), PB_NATIVE_AGENT: exe } },
    );
  } catch (e) {
    if (e.code === 1 || e.code === 1223)
      throw Error(
        "Setup was cancelled or Windows could not authorize it. Try again to approve.",
      );
    if (e.code === 15)
      throw Error(
        "Windows could not verify the PlayBound service signature. Setup stopped.",
      );
    if (e.code === 14)
      throw Error(
        "The updated service failed verification. The previous version was restored.",
      );
    if (e.code === 7)
      throw Error(
        "This service belongs to another installation or Windows account.",
      );
    if (e.code === 8) throw Error("Stop the game before removing the service.");
    throw Error(
      "Windows service setup failed (code " +
        e.code +
        "). Check Windows Services before retrying.",
    );
  }
}
const hidden = { windowsHide: true };
let pipe;
async function endpoint() {
  if (!pipe) {
    const { stdout } = await run(
      path.join(process.env.SystemRoot, "System32", "whoami.exe"),
      ["/user", "/fo", "csv", "/nh"],
      hidden,
    );
    const sid = stdout.match(/S-1-5-[0-9-]+/i)?.[0];
    if (!sid) throw Error("Cannot identify your Windows account.");
    pipe = "\\\\.\\pipe\\PlayBound.NativePilot." + sid;
  }
  return pipe;
}

// Local Forge reserves OpenArena's tenth port. Every other Windows room
// uses the exact service port from the catalog.
function localPort(game = "openarena") {
  const games = require("./games.json");
  if (typeof game !== "string" || !Object.hasOwn(games,game) || !(games[game].windows || games[game].windowsPrepared))
    throw Error("Unsupported Windows game.");
  return game === "openarena" ? 27969 : games[game].port;
}
async function request(action) {
  const port = localPort(action.game);
  const name = await endpoint();
  return new Promise((resolve, reject) => {
    let text = "";
    const client = net.connect(name, () =>
      client.write(JSON.stringify(action) + "\n"),
    );
    client.setTimeout(28000, () =>
      client.destroy(Error("Windows server agent timed out.")),
    );
    client.on("data", (data) => {
      text += data;
      if (text.length > 65536)
        client.destroy(Error("Invalid response from Windows agent."));
      else if (text.endsWith("\n")) client.end();
    });
    client.on("error", reject);
    client.on("end", () => {
      try {
        const data = JSON.parse(text);
        if (data.error) throw Error(data.error);
        if (
          data.native !== true ||
          data.port !== port ||
          data.ip !== "127.0.0.1"
        )
          throw Error("Invalid pilot endpoint.");
        resolve(data);
      } catch (e) {
        reject(e);
      }
    });
  });
}
async function active() {
  try {
    return await request({ action: "status" });
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ECONNREFUSED") return null;
    throw e;
  }
}
async function launch() {
  const child = spawn(exe, ["--session"], {
    ...hidden,
    detached: true,
    stdio: "ignore",
  });
  let failed;
  child.on("error", (e) => {
    failed = e;
  });
  child.unref();
  for (let i = 0; i < 80; i++) {
    await wait(150);
    if (failed) throw failed;
    if (await active()) return;
    if (child.exitCode != null) break;
  }
  throw Error("Windows pilot did not start. Check the native host build.");
}
async function registered() {
  try {
    await run(
      path.join(process.env.SystemRoot, "System32", "sc.exe"),
      ["query", "PlayBoundNativePilot"],
      hidden,
    );
    return true;
  } catch (e) {
    if (e.code === 1060) return false;
    throw Error("Could not check the Windows pilot service.");
  }
}
async function repair(progress) {
  const data = await active().catch((e) => {
    if (e.code !== "ECONNREFUSED") throw e;
  });
  if (session || data?.service === false)
    throw Error("Close the session pilot before repairing the service.");
  if (data?.strategyActive)
    throw Error("Stop the remaining game servers before repairing the service.");
  if (data?.ddnetActive)
    throw Error("Stop DDNet before repairing the service.");
  if (data?.teeActive) {
    const tee = await request({ action: "status", game: "teeworlds" });
    if (tee.rooms.some((r) => r.players !== 0))
      throw Error("Stop Teeworlds before repairing the service.");
  }
  if (data?.rooms.some((r) => r.players > 0))
    throw Error("Wait for all players to leave before repairing the service.");
  if (signed) await forge.prepareHost(forge.release, root, progress);
  progress("Verifying the Windows repair package");
  await require("./nativePackage").prepare(root, progress);
  progress("Approve PlayBoundPilot.exe to repair the local service");
  await setup("--repair");
  if (!(await active())?.service)
    throw Error("The repaired service did not respond.");
}
async function install(progress) {
  progress("Checking Windows service");
  await fs.mkdir(state, { recursive: true });
  if (!(await active())) {
    if (signed) await forge.prepareHost(forge.release, root, progress);
    await fs.access(exe).catch(() => {
      throw Error("Prepare the native pilot build first.");
    });
    progress("Verifying Windows game servers and strategy packages");
    await require("./nativePackage").prepare(root, progress);
    if (session) await launch();
    else {
      progress(
        "Approve PlayBoundPilot.exe in Windows to register the local test service",
      );
      await setup((await registered()) ? "--repair" : "--install");
      if (!(await active())?.service)
        throw Error("The Windows service did not respond.");
    }
  }
  await fs.writeFile(flag, "1");
}
async function installed() {
  return (
    (session && !!(await fs.stat(flag).catch(() => null))) || !!(await active())
  );
}
let lastChange = 0;
async function command(input) {
  if (!["start", "stop", "restart", "map", "status"].includes(input.action))
    throw Error("Unsupported operation.");
  if (session && !(await active())) await launch();
  // The engine limits bursts of local admin packets. Allow queries to
  // settle before another command and avoid replaying a successful change.
  if (input.action !== "status") {
    const remaining = 2000 - (performance.now() - lastChange);
    if (lastChange && remaining > 0) await wait(remaining);
    lastChange = performance.now();
  }
  return request(input);
}
async function uninstall() {
  const data = await active();

  if (
    data?.strategyActive ||
    data?.ddnetActive ||
    data?.teeActive ||
    data?.rooms.some((r) => r.state !== "stopped")
  )
    throw Error("Stop the room first.");
  const service = data?.service || (!data && !session && (await registered()));
  if (service && signed) await forge.prepareHost(forge.release, root, () => {});
  if (service) await setup("--remove");
  else if (data) await request({ action: "exit" });
  await fs.rm(flag, { force: true });
}
// Disposable gateway only. No website or production enrollment.
const key = crypto.randomBytes(32).toString("hex");
module.exports = {
  native: true,
  localPort,
  registered,
  status: active,
  pair: (ticket) => request({ action: "pair", ticket }),
  unlink: () => request({ action: "unlink" }),
  installed,
  install,
  repair,
  uninstall,
  command,
  identity: async () => key,
};

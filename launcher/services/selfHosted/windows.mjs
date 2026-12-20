import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  stat,
  writeFile,
  rename,
  unlink,
} from "node:fs/promises";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const name = "PlayBound-Test-Host";
const home = process.env.PLAYBOUND_LOCAL_ROOT || "D:\\PlayBound\\SelfHosted";
const image = join(home, "ubuntu.wsl");
const disk = join(home, "Ubuntu");
const checksum =
  "bb415d824822c4b878125729af451a5d18fb13d1cf5cbed9a7393ad64ac6039e";
const here = fileURLToPath(new URL(".", import.meta.url));
function run(exe, args, input, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(exe, args, {
      windowsHide: true,
      timeout,
      cwd: process.env.SystemRoot,
      env: { ...process.env, WSL_UTF8: "1" },
    });
    let log = "";
    for (const stream of [proc.stdout, proc.stderr])
      stream.on(
        "data",
        (chunk) =>
          (log = (log + chunk.toString().replaceAll("\0", "")).slice(-2400)),
      );
    proc.on("error", reject);
    proc.on("close", (code) =>
      code === 0
        ? resolve(log.trim())
        : reject(Error(log.trim() || "Operation timed out. Please retry.")),
    );
    proc.stdin.on("error", () => {});
    proc.stdin.end(input);
  });
}
const wsl = (...args) => run("wsl.exe", args);
const inside = (user, args, input, timeout) =>
  run(
    "wsl.exe",
    ["-d", name, "-u", user, "--cd", "/", "--exec", ...args],
    input,
    timeout,
  );
const exists = async (path) => !!(await stat(path).catch(() => null));
async function ownsMachine() {
  const names = (await wsl("--list", "--quiet"))
    .split(/\r?\n/)
    .map((x) => x.trim());
  if (!names.includes(name)) return false;
  const registered = await run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "(Get-ChildItem 'HKCU:/Software/Microsoft/Windows/CurrentVersion/Lxss' | Get-ItemProperty | Where-Object DistributionName -eq 'PlayBound-Test-Host').BasePath",
  ]);
  if (registered.toLowerCase() !== disk.toLowerCase())
    throw Error("WSL machine path mismatch.");
  if (
    !(await exists(join(disk, "ext4.vhdx"))) ||
    !(await exists(join(home, "created")))
  )
    throw Error("A different instance already has this name. Setup stopped.");
  return true;
}
export async function prepare(progress) {
  await mkdir(home, { recursive: true });
  if (!(await ownsMachine())) {
    if (await exists(disk))
      throw Error("Instance directory already exists. Refusing to replace it.");
    if (!(await exists(image))) {
      progress("Downloading Ubuntu 24.04 LTS (389 MB)");
      await run(
        "curl.exe",
        [
          "-fsS",
          "--retry",
          "2",
          "https://releases.ubuntu.com/noble/ubuntu-24.04.5-wsl-amd64.wsl",
          "-o",
          image + ".part",
        ],
        null,
        900000,
      );
      await rename(image + ".part", image);
    }
    progress("Verifying Ubuntu image");
    const digest = createHash("sha256");
    for await (const chunk of createReadStream(image)) digest.update(chunk);
    if (digest.digest("hex") !== checksum)
      throw Error("Ubuntu image failed verification.");
    progress("Creating a separate Ubuntu instance");
    await run(
      "wsl.exe",
      ["--import", name, disk, image, "--version", "2"],
      null,
      300000,
    );
    await writeFile(join(home, "created"), name);
  }
  const config =
    "[boot]\nsystemd=true\n[automount]\nenabled=false\n[interop]\nenabled=false\nappendWindowsPath=false\n";
  if (
    (await inside("root", ["cat", "/etc/wsl.conf"]).catch(() => "")) !==
    config.trim()
  ) {
    await inside("root", ["tee", "/etc/wsl.conf"], config);
    await wsl("--terminate", name);
  }
  progress("Checking Linux services");
  return inside("root", [
    "sh",
    "-ec",
    'cat /etc/os-release; test "$(cat /proc/1/comm)" = systemd; if mountpoint -q /mnt/c || mountpoint -q /mnt/d; then exit 1; fi',
  ]);
}
export async function install(progress) {
  await prepare(progress);
  progress("Installing OpenArena and its server tools");

  await inside(
    "root",
    [
      "install",
      "-m",
      "0755",
      "/dev/stdin",
      "/usr/local/bin/playbound-agent.new",
    ],
    (await readFile(join(here, "agent.py"), "utf8")).replaceAll("\r", ""),
  );
  await inside(
    "root",
    ["bash", "-se"],
    (await readFile(join(here, "install.sh"), "utf8")).replaceAll("\r", ""),
    900000,
  );
  await writeFile(join(home, "installed"), "1");
}
export async function identity() {
  if (!(await installed())) throw Error("Unknown test machine.");
  return inside("pbhost", [
    "python3",
    "-c",
    [
      "import pathlib, secrets, os",
      "os.umask(0o077)",
      "p = pathlib.Path('/var/lib/playbound/machine.key')",
      "if not p.exists(): p.open('x').write(secrets.token_hex(32))",
      "print(p.read_text())",
    ].join("\n"),
  ]);
}
export async function uninstall() {
  if (!(await installed())) throw Error("No test instance installed.");
  const status = await command({ action: "status" });
  if (!Array.isArray(status.rooms) || status.rooms.length)
    throw Error("Stop all local servers first.");
  await inside("root", [
    "bash",
    "-ec",
    [
      "systemctl disable --now playbound-local.service",
      "unlink /etc/systemd/system/playbound-local.service",
      "unlink /usr/local/bin/playbound-agent",
      "if test -f /usr/local/bin/playbound-agent.previous; then unlink /usr/local/bin/playbound-agent.previous; fi",
      "systemctl daemon-reload",
    ].join("\n"),
  ]);
  await unlink(join(home, "installed"));
}
export async function installed() {
  return (await exists(join(home, "installed"))) && (await ownsMachine());
}
export async function command(action) {
  const result = await inside(
    "pbhost",
    [
      "sh",
      "-ec",
      'for i in $(seq 1 50); do if test -S /run/playbound-local/control; then exec /usr/local/bin/playbound-agent; fi; sleep 0.2; done; echo "PlayBound agent did not start"; exit 1',
    ],
    JSON.stringify(action),
    45000,
  );
  const data = JSON.parse(result);
  if (data.rooms?.some((r) => r.state === "online") && !data.held) keepAlive();
  return data;
}

// A systemd unit by itself does not keep WSL alive. Hold only while a game runs.
export function keepAlive() {
  const child = spawn(
    "wsl.exe",
    [
      "-d",
      name,
      "-u",
      "pbhost",
      "--cd",
      "/",
      "--exec",
      "flock",
      "-n",
      "/var/lib/playbound/keep",
      "sh",
      "-c",
      "while pgrep -u pbhost -x ioq3ded >/dev/null; do sleep 10; done",
    ],
    { windowsHide: true, detached: true, stdio: "ignore" },
  );
  child.unref();
}

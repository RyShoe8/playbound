import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

export function prepareZomboidStaging(dir, install, port, slots, name, steam = false) {
  const configDir = path.join(dir, "Server");
  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const config = path.join(configDir, "PlayBound.ini");
  let lines = [];
  try { lines = fs.readFileSync(config, "utf8").split(/\r?\n/); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const managed = {
    PublicName: name, MaxPlayers: slots, DefaultPort: port, UDPPort: port + 1,
    Public: false, UPnP: false, RCONPort: 0,
  };
  lines = lines.filter(line => !Object.hasOwn(managed, line.split("=", 1)[0]));
  while (lines.length && lines.at(-1) === "") lines.pop();
  for (const [key, value] of Object.entries(managed)) lines.push(key + "=" + value);
  const temp = config + "." + randomBytes(8).toString("hex");
  fs.writeFileSync(temp, lines.join("\n") + "\n", { mode: 0o600, flag: "wx" });
  fs.renameSync(temp, config);

  // Keep the publisher's Linux classpath and native library settings. Bound
  // the staging heap without editing the shared depot.
  const vm = JSON.parse(fs.readFileSync(path.join(install, "ProjectZomboid64.json"), "utf8"));
  const args = vm.vmArgs.filter(arg => !/^-Xm[sx]|^-Dzomboid\.steam=/.test(arg));
  return [...args, "-Xmx2g", steam ? "-Dzomboid.steam=1" : "-Dzomboid.steam=0", "-cp", vm.classpath.join(":"),
    vm.mainClass.replaceAll("/", "."), "-cachedir=" + dir, "-servername", "PlayBound",
    ...(steam ? [] : ["-nosteam"]), "-port", String(port), "-udpport", String(port + 1)];
}

export function firstZomboidConsoleInput(dir) {
  if (fs.existsSync(path.join(dir, "db", "PlayBound.db"))) return "";
  const file = path.join(dir, "admin-password");
  try { fs.writeFileSync(file, randomBytes(24).toString("hex"), { flag: "wx", mode: 0o600 }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  const password = fs.readFileSync(file, "utf8").trim();
  return password + "\n" + password + "\n";
}

export function parseZomboidPlayers(output) {
  // Some builds print a plain console line, others prepend the native log header.
  const match = /^(?:LOG\s*:\s*General\s+(?:f:\d+\s+)?(?:st:\S+|,\s*\S+)\s*>\s*)?Players connected \((\d{1,3})\):[ \t]*\r?$/m.exec(output);
  return match ? { players: Number(match[1]), maxPlayers: null, bots: 0 } : null;
}

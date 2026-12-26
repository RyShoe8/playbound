import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

// Project Zomboid resolves media relative to the real depot. A symlinked
// media tree breaks animation and world loading. Mount only steamapps
// writable under the private room UID, leaving the game itself read-only.
export function requirePrivateWorkshop(install) {
  const cache = path.join(install, "steamapps");
  const info = fs.lstatSync(cache, { throwIfNoEntry:false });
  if (!info?.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0 ||
      process.getuid() === 0 || fs.realpathSync(cache) !== cache) {
    throw Error("Zomboid Workshop needs a private steamapps mount");
  }
  fs.accessSync(cache, fs.constants.W_OK);
}

export function prepareZomboidStaging(dir, install, port, slots, name, steam = false, journal) {
  if (journal !== undefined && typeof journal !== "boolean") throw Error("Invalid Workshop selection");
  if (journal && !steam) throw Error("Skill Recovery Journal needs Steam");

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
  const pack = {
    WorkshopItems: "3077900375;2896041179;2503622437",
    Mods: "\\ChuckleberryFinnAlertSystem;\\errorMagnifier;\\SkillRecoveryJournal",
  };
  for (const line of lines) {
    const match = /^(WorkshopItems|Mods)\s*=\s*(.+)$/i.exec(line.trim());
    if (!match) continue;
    if (journal === undefined || !Object.hasOwn(pack, match[1]) ||
        pack[match[1]].replaceAll("\\", "") !== match[2].replaceAll("\\", "")) {
      throw Error("Review existing Zomboid mods before changing the Workshop selection");
    }
  }
  if (journal !== undefined) {
    managed.WorkshopItems = journal ? pack.WorkshopItems : "";
    managed.Mods = journal ? pack.Mods : "";
  }
  lines = lines.filter(line => !Object.hasOwn(managed, line.split("=", 1)[0].trim()));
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

// Keep startup evidence local to this child, including split pipe writes.
export function zomboidStartupProbe(cursor, ctx) {
  const journal = ctx?.settings?.skillRecoveryJournal === true;
  let journalLoaded = false;
  let journalInitialized = false;
  const tails = new Map();
  let started = false;
  let failure = "";
  return {
    observe(stream, chunk) {
      const text = (tails.get(stream) || "") + String(chunk);
      if (journal) {
        if (/LOG\s*:\s*Mod\s+[^\r\n]*> loading SkillRecoveryJournal\b/.test(text)) journalLoaded = true;
        if (/LOG\s*:\s*Lua\s+[^\r\n]*> \[SRJ\]/.test(text)) journalInitialized = true;
      }
      const missing = /required mod "([^"\r\n]{1,128})" not found/i.exec(text);
      if (missing) failure = "Project Zomboid could not load required mod " + missing[1];
      if (/\*{3,} SERVER STARTED \*{3,}/i.test(text)) started = true;
      tails.set(stream, text.slice(-256));
    },
    async verify(child, deadline) {
      let log;
      try {
        if (cursor) log = await fs.promises.open(cursor.file, "r");
        let offset = cursor?.size ?? 0;
        const buffer = log && Buffer.alloc(32768);
        while (!failure && child.exitCode === null && !child.signalCode && Date.now() < deadline) {
          if (log) {
            const info = await log.stat();
            if (info.dev !== cursor.dev || info.ino !== cursor.ino || info.size < offset) return "Project Zomboid startup log changed";
            if (info.size > offset) {
              const { bytesRead } = await log.read(buffer, 0, buffer.length, offset);
              if (!bytesRead) return "Project Zomboid startup log was interrupted";
              this.observe("log", buffer.subarray(0, bytesRead));
              offset += bytesRead;
              continue;
            }
          }
          if (started) break;
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      } catch {
        return "Project Zomboid startup log is unavailable";
      } finally {
        if (log) await log.close();
      }
      if (!failure && started && journal && !(journalLoaded && journalInitialized)) {
        return "Skill Recovery Journal did not finish loading in this room";
      }
      return failure || (started ? "" : "Project Zomboid did not finish loading its world");
    },
  };
}

export function parseZomboidPlayers(output) {
  // Some builds print a plain console line, others prepend the native log header.
  const match = /^(?:LOG\s*:\s*General\s+(?:f:\d+\s+)?(?:st:\S+|,\s*\S+)\s*>\s*)?Players connected \((\d{1,3})\):[ \t]*\r?$/m.exec(output);
  return match ? { players: Number(match[1]), maxPlayers: null, bots: 0 } : null;
}

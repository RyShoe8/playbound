const fs = require("node:fs");
const path = require("node:path");

const MAX_UT99_BYTES = 1024 * 1024;
const slots = "UTMenu.SlotWindow";
const ladder = "Botpack.Ladder";
const sections = [slots, ladder];
const beaten = "HasBeatenGame";

function invalid() { throw new Error("Invalid or ambiguous UT99 ladder data"); }

function validateUt99Filter(filter) {
  if (filter.directory.path !== "{installDir}/System" ||
      Object.keys(filter.directory).some(k => !["requires", "path"].includes(k)) ||
      Object.keys(filter).some(k => !["directory", "files", "notice"].includes(k)) ||
      !Array.isArray(filter.files) || filter.files.length !== 1 || filter.files[0] !== "User.ini") invalid();
}

// OldUnreal Windows/Installer/install.php installs User.ini under System.
// The downloader UT_GOTY.exe alone is never evidence of a playable install.
function verifiedUt99System(dir) {
  try {
    if (!path.isAbsolute(dir) || path.basename(dir).toLowerCase() !== "system") return false;
    const root = path.dirname(dir);
    for (let p = root; ; p = path.dirname(p)) {
      const stat = fs.lstatSync(p);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
      if (path.dirname(p) === p) break;
    }
    const dirs = fs.readdirSync(root).filter(n => /^system(?:64|arm64)?$/i.test(n));
    if (dirs.filter(n => /^system$/i.test(n)).length !== 1) return false;
    for (const name of dirs) {
      const folder = path.join(root, name);
      const stat = fs.lstatSync(folder);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
      const files = fs.readdirSync(folder);
      const configs = files.filter(n => /^user\.ini$/i.test(n));
      if (!/^system$/i.test(name)) {
        if (configs.length) return false;
        continue;
      }
      if (configs.length !== 1 || configs[0] !== "User.ini" ||
          files.filter(n => /^UnrealTournament\.exe$/i.test(n)).length !== 1) return false;
      for (const file of ["User.ini", "UnrealTournament.exe"]) {
        const entry = fs.lstatSync(path.join(dir, file));
        if (!entry.isFile() || entry.isSymbolicLink() || entry.nlink !== 1) return false;
        if (file === "User.ini" && (!entry.size || entry.size > MAX_UT99_BYTES)) return false;
      }
    }
    return true;
  } catch { return false; }
}

// UTMenu/SlotWindow.uc reads skill, team, five rank/position pairs,
// sex, face and player name. Names also flow into UpdateURL.
function validateSlot(value) {
  const parts = value.split("\\");
  if (parts.length !== 15 || !/^[0-7]$/.test(parts[0]) || !/^(?:[0-9]|10)$/.test(parts[1]) ||
      !/^[MF]$/.test(parts[12]) || !/^[0-9]$/.test(parts[13]) ||
      !/^[A-Za-z0-9_. -]{1,32}$/.test(parts[14]) || parts[14].trim() !== parts[14]) invalid();
  for (let i = 2; i < 12; i += 2) {
    if (!/^[0-8]$/.test(parts[i]) || !/^(?:-1|[0-9]|[12][0-9]|3[01])$/.test(parts[i + 1])) invalid();
  }
}

function check(text) {
  if (typeof text !== "string" || text.length > MAX_UT99_BYTES ||
      /[^\t\n\r\x20-\xff]|\r(?!\n)|\x7f/.test(text)) invalid();
}

// Read as Latin-1 to keep all local bytes, including legacy binds and BOM.
// Record only the spans we may edit. Never deserialize or run commands.
function parse(text) {
  check(text);
  const headers = new Map(), values = new Map();
  let section, hasHeader = false;
  for (let pos = text.startsWith("\xef\xbb\xbf") ? 3 : 0; pos < text.length;) {
    const lf = text.indexOf("\n", pos);
    const end = lf < 0 ? text.length : lf - Number(text[lf - 1] === "\r");
    const line = text.slice(pos, end);
    pos = lf < 0 ? text.length : lf + 1;
    if (/^[ \t]*(?:$|;|#|\/\/)/.test(line)) continue;
    if (/^[ \t]*\[/.test(line)) {
      const header = /^\[([^\[\]]+)\][ \t]*$/.exec(line);
      if (!header || header[1].trim() !== header[1]) invalid();
      hasHeader = true;
      section = sections.find(name => name.toLowerCase() === header[1].toLowerCase());
      if (section && headers.has(section)) invalid();
      if (section) headers.set(section, pos);
      continue;
    }
    const equals = line.indexOf("=");
    if (!hasHeader || equals < 1) invalid();
    if (!section) continue;
    const key = line.slice(0, equals);
    let name;
    if (section === slots && /^Saves\[[0-4]\]$/i.test(key)) name = "Saves[" + key[6] + "]";
    else if (section === ladder && /^HasBeatenGame$/i.test(key)) name = beaten;
    else {
      if (/^[^a-z]*(?:saves|hasbeatengame)/i.test(key)) invalid();
      continue;
    }
    if (values.has(name)) invalid();
    let value = line.slice(equals + 1);
    if (name === beaten) {
      if (!/^(true|false)$/i.test(value)) invalid();
      value = /^true$/i.test(value) ? "True" : "False";
    } else if (value) validateSlot(value);
    values.set(name, { value, start: end - value.length, end, section });
  }
  if (!hasHeader) invalid();
  return { headers, values };
}

function projectUt99Ladder(text) {
  const { values } = parse(text);
  let result = "";
  for (const section of sections) {
    let lines = "";
    for (const [name, item] of values) {
      if (item.section === section && item.value && item.value !== "False") lines += name + "=" + item.value + "\n";
    }
    if (lines) result += "[" + section + "]\n" + lines;
  }
  check(result);
  return result;
}

function mergeUt99Ladder(destination, incoming) {
  if (!incoming || projectUt99Ladder(incoming) !== incoming) invalid();
  const local = parse(destination);
  const source = parse(incoming);
  const newline = destination.match(/\r?\n/)?.[0] || "\n";
  const edits = [];
  let append = "";
  for (const section of sections) {
    let missing = "";
    for (const [key, item] of source.values) {
      if (item.section !== section) continue;
      const current = local.values.get(key);
      if (current) edits.push({ ...current, value: item.value });
      else missing += key + "=" + item.value + newline;
    }
    if (!missing) continue;
    const start = local.headers.get(section);
    if (start === undefined) {
      append += "[" + section + "]" + newline + missing;
      continue;
    }
    if (destination[start - 1] !== "\n") missing = newline + missing;
    edits.push({ start, end: start, value: missing });
  }
  let result = destination;
  edits.sort((a, b) => b.start - a.start);
  for (const { start, end, value } of edits) result = result.slice(0, start) + value + result.slice(end);
  if (append) result += (result.endsWith("\n") ? "" : newline) + append;
  check(result);
  return result;
}

module.exports = { MAX_UT99_BYTES, validateUt99Filter, verifiedUt99System, projectUt99Ladder, mergeUt99Ladder };

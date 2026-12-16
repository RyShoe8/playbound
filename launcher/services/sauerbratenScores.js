// fpsgame/monster.cpp stores decimal seconds. engine/command.cpp writecfg
// serializes these aliases as bestscore_map = [123], quoting path names.
// As in filteredSaves, use latin1 strings to round-trip local bytes exactly.
const MAX_SAUERBRATEN_BYTES = 1024 * 1024;
const BOM = "\xef\xbb\xbf";
const SCORE = /^(bestscore_[A-Za-z0-9_.-]+|"bestscore_[A-Za-z0-9_./ -]+") = \[(0|[1-9][0-9]{0,9})\]$/;

function invalid() {
  throw new Error("Invalid or ambiguous Sauerbraten score config");
}

function checkSize(text) {
  if (typeof text !== "string" || text.length > MAX_SAUERBRATEN_BYTES ||
      /[^\x09\x0a\x0d\x20-\xff]|\r(?!\n)/.test(text)) invalid();
}

// Only track nesting, comments and CubeScript caret escapes. Never evaluate
// binds, aliases or expressions, or edit apparent scores inside their bodies.
function scanLocal(line, stack) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === "^") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "/" && line[i + 1] === "/") break;
    else if (c === "[" || c === "(") {
      if (stack.length >= 128) invalid();
      stack.push(c === "[" ? "]" : ")");
    } else if (c === "]" || c === ")") {
      if (stack.pop() !== c) invalid();
    } else if (c === ";" && !stack.length) invalid();
  }
  if (quoted) invalid();
}

function parse(text, scoresOnly = false) {
  checkSize(text);
  const scores = new Map(), stack = [];
  const start = text.startsWith(BOM) ? BOM.length : 0;
  for (let pos = start; pos < text.length;) {
    const lf = text.indexOf("\n", pos);
    const end = lf < 0 ? text.length : lf - Number(text[lf - 1] === "\r");
    const line = text.slice(pos, end);
    if (!stack.length && /^[ \t]*(?:alias[ \t]+)?"?bestscore_/i.test(line)) {
      const match = SCORE.exec(line);
      if (!match || Number(match[2]) > 2147483647) invalid();
      const name = match[1];
      const quoted = name.startsWith('"');
      const map = quoted ? name.slice(11, -1) : name.slice(10);
      if (map.length > 249 || quoted !== /[ /]/.test(map) ||
          map.split("/").some(part => !part || part.trim() !== part || part === "." || part === "..")) invalid();
      const key = map.toLowerCase();
      if (scores.has(key)) invalid();
      scores.set(key, { name, value: match[2], start: pos, end });
    } else if (scoresOnly) {
      if (line.length) invalid();
    } else scanLocal(line, stack);
    pos = lf < 0 ? text.length : lf + 1;
  }
  if (stack.length) invalid();
  return scores;
}

function assignment({ name, value }) {
  return name + " = [" + value + "]";
}

function projectSauerbratenScores(text) {
  const snapshot = Array.from(parse(text).values(), score => assignment(score) + "\n").join("");
  checkSize(snapshot);
  return snapshot;
}

function mergeSauerbratenScores(destination, incoming) {
  const pending = parse(incoming, true);
  if (!pending.size) invalid();
  const local = parse(destination);
  const newline = destination.match(/\r?\n/)?.[0] || "\n";
  let result = "", cursor = 0;
  for (const [key, current] of local) {
    const score = pending.get(key);
    if (!score) continue;
    if (score.name !== current.name) invalid();
    result += destination.slice(cursor, current.start) + assignment(Number(current.value) < Number(score.value) ? current : score);
    cursor = current.end;
    pending.delete(key);
  }
  result += destination.slice(cursor);
  if (pending.size && result && result !== BOM && !result.endsWith("\n")) result += newline;
  for (const score of pending.values()) result += assignment(score) + newline;
  checkSize(result);
  return result;
}

module.exports = { MAX_SAUERBRATEN_BYTES, projectSauerbratenScores, mergeSauerbratenScores };

"use strict";

// Opt-in via the catalog's picked-world rule. Only normalized score JSON
// belongs in snapshots and cloud storage, never executable Lua or disks.
const tables = new Map([
  // RetroDNA itch.io upload 20487995. Digest excludes the five score records.
  ["1942", { title: "1942 v1.0.4", disk: true, size: 901120, offset: 5632,
    original: "a717111cf22b54ab8bb250df0bf047cac0274c62009ebe5e772d9ce088a3dbb3",
    digest: "57dcf6a75ac720514eca4795f5bc50084024d9b23a879190c0d4ef46a4ffc5f6" }],
  // Demo 0.51, Windows upload 102019: conf.lua and framework/savegame.lua.
  ["blue-revolver-demo", { identity: "blue-revolver-v05", title: "BLUE REVOLVER demo" }],
]);

function invalid() {
  throw new Error("Expected a complete demo scoreboard with three-letter initials.");
}

function parseLocal(text) {
  const body = /^\s*\{\s*scoreboard\s*=\s*\{([^]*)\}\s*\}\s*$/.exec(text);
  if (!body) invalid();
  // Tserial writes records in rank order, but key order within a row varies.
  const rows = body[1].split(/\}\s*,\s*\{/);
  if (rows.length !== 5 && rows.length !== 6) invalid();
  return rows.map((row, i) => {
    row = row.trim();
    if (i === 0) {
      if (!row.startsWith("{")) invalid();
      row = row.slice(1);
    }
    if (i === rows.length - 1) {
      if (!row.endsWith("}")) invalid();
      row = row.slice(0, -1);
    }
    const fields = new Map();
    for (const part of row.split(",")) {
      const match = /^(name|score|clear|noDeath)\s*=\s*("[A-Z!]{3}"|0|[1-9]\d{0,11}|true|false)$/.exec(part.trim());
      if (!match || fields.has(match[1])) invalid();
      fields.set(match[1], JSON.parse(match[2]));
    }
    return Object.fromEntries(fields);
  });
}

function project(bytes, staged) {
  if (bytes.length > 8192) invalid();
  const text = bytes.toString("utf8");
  const rows = staged ? JSON.parse(text) : parseLocal(text);
  // The demo shifts the previous fifth entry down to slot six on insertion.
  if (!Array.isArray(rows) || (rows.length !== 5 && rows.length !== 6)) invalid();
  const scores = rows.map(row => {
    if (!row || typeof row.name !== "string" || !/^[A-Z!]{3}$/.test(row.name) ||
        !Number.isSafeInteger(row.score) || row.score < 0 || row.score > 999999999999 ||
        typeof row.clear !== "boolean" || typeof row.noDeath !== "boolean") invalid();
    return {name:row.name, score:row.score, clear:row.clear, noDeath:row.noDeath};
  });
  const json = Buffer.from(JSON.stringify(scores));
  if (!staged) return json;
  if (!json.equals(bytes)) invalid();
  const records = scores.map(s => `{name="${s.name}",score=${s.score},clear=${s.clear},noDeath=${s.noDeath}}`);
  return Buffer.from("{scoreboard={\n" + records.join(",\n") + "\n}}\n");
}

module.exports = { tables, project };

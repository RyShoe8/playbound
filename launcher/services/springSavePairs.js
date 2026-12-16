"use strict";

// Relative to Saves/. Both loaders try .ssf before .slsf. Reject ambiguity.
// https://github.com/ZeroK-RTS/Zero-K/blob/623b54e/LuaUI/Widgets/gui_savegame.lua#L131-L176
// https://github.com/beyond-all-reason/BYAR-Chobby/blob/b2fa121/LuaMenu/widgets/gui_loadgame.lua#L85-L128
function validatePairs(relativeNamesArray) {
  if (!Array.isArray(relativeNamesArray)) throw new Error("Invalid Spring save list");
  const slots = new Map();
  for (const name of relativeNamesArray) {
    // Stems enter start scripts. No paths, aliases, devices or delimiters.
    const match = typeof name === "string" && /^([A-Za-z0-9][A-Za-z0-9_-]{0,127})\.(lua|ssf|slsf)$/.exec(name);
    if (!match || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(match[1])) {
      throw new Error("Unapproved Spring save name");
    }
    const [, stem, ext] = match;
    const key = stem.toLowerCase();
    const slot = slots.get(key) || { stem, metadata: false, state: false };
    const kind = ext === "lua" ? "metadata" : "state";
    if (slot.stem !== stem || slot[kind]) throw new Error("Duplicate or ambiguous Spring save");
    slot[kind] = true;
    slots.set(key, slot);
  }
  for (const slot of slots.values()) {
    if (!slot.metadata || !slot.state) throw new Error("Orphan Spring save");
  }
}

// Both widgets call table.save without a header. Bare keys, %q strings,
// integer frames, one nested os.date("*t"). gameID and isdst can be nil.
// https://github.com/ZeroK-RTS/Zero-K/blob/623b54e/LuaUI/Widgets/gui_savegame.lua#L212-L240
// https://github.com/ZeroK-RTS/Zero-K/blob/623b54e/LuaUI/savetable.lua#L108-L167
// https://github.com/beyond-all-reason/Beyond-All-Reason/blob/16bd1f4/luaui/Widgets/gui_savegame.lua#L58-L91
// https://github.com/beyond-all-reason/Beyond-All-Reason/blob/16bd1f4/luaui/savetable.lua#L124-L180
function invalid() {
  throw new Error("Invalid Spring save metadata");
}

function validateMetadata(latin1Text, expectedGameName) {
  if (typeof latin1Text !== "string" || latin1Text.length > 16384 ||
      /[^\x09\x0a\x0d\x20-\x7e\x80-\xff]/.test(latin1Text)) invalid();

  let pos = 0;
  function skip() {
    while (pos < latin1Text.length && /[ \t\r\n]/.test(latin1Text[pos])) pos++;
  }
  function take(token) {
    skip();
    if (!latin1Text.startsWith(token, pos)) return false;
    pos += token.length;
    return true;
  }
  function expect(token) {
    if (!take(token)) invalid();
  }
  function read(pattern) {
    skip();
    pattern.lastIndex = pos;
    const match = pattern.exec(latin1Text);
    if (!match) invalid();
    pos = pattern.lastIndex;
    return match[0];
  }
  const integer = (min, max) => () => {
    const n = Number(read(/(?:0|[1-9][0-9]{0,9})/y));
    if (n < min || n > max) invalid();
  };
  const quoted = pattern => () => {
    // No long strings, line continuations, numeric escapes or control bytes.
    const value = read(/"(?:[^"\\\r\n\t]|\\["\\])*"/y).slice(1, -1);
    if (pattern && !pattern.test(value)) invalid();
    return value;
  };
  function table(fields, optional) {
    expect("{");
    const seen = new Set();
    while (!take("}")) {
      const key = read(/[A-Za-z][A-Za-z0-9]*/y);
      if (!Object.hasOwn(fields, key) || seen.has(key)) invalid();
      seen.add(key);
      expect("=");
      fields[key]();
      if (!take(",")) {
        expect("}");
        break;
      }
    }
    if (Object.keys(fields).some(key => key !== optional && !seen.has(key))) invalid();
  }

  const frame = integer(0, 2147483647);
  const version = quoted(/^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9_.+ -]{0,127}$/);
  expect("return");
  table({
    description: quoted(),
    gameName: () => {
      const name = quoted(/^(?:Zero-K|Beyond All Reason)$/)();
      if (expectedGameName !== undefined && name !== expectedGameName) invalid();
    },
    gameVersion: version,
    engineVersion: version,
    gameID: quoted(/^[A-Za-z0-9_-]{1,128}$/),
    gameframe: frame,
    totalGameframe: frame,
    map: quoted(/^(?!.*\.\.)(?! +$)[A-Za-z0-9_()[\] +.'!-]{1,255}$/),
    // The loaders substitute this into MyPlayerName=...; via Lua gsub.
    playerName: quoted(/^[A-Za-z0-9_()[\] .+\x80-\xff-]{1,128}$/),
    date: () => table({
      year: integer(1, 9999), month: integer(1, 12), day: integer(1, 31),
      hour: integer(0, 23), min: integer(0, 59), sec: integer(0, 60),
      wday: integer(1, 7), yday: integer(1, 366),
      isdst: () => { if (!take("true")) expect("false"); }
    }, "isdst")
  }, "gameID");
  skip();
  if (pos !== latin1Text.length) invalid();
}

module.exports = { validatePairs, validateMetadata };

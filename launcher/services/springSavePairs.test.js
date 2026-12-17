const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validatePairs, validateMetadata } = require("./springSavePairs");

// Synthetic fixtures following gui_savegame.lua and savetable.lua, not Lua execution.
const zk = [
  "return {",
  '  description = "A \\"quote\\" and \\\\ -- {} \xe9",',
  '  engineVersion = "105.1.1-1723-gd990800 BAR105",',
  '  gameID = "123456789abcdef0123456789abcdef0",',
  '  gameName = "Zero-K",',
  '  gameVersion = "v1.12.3.0",',
  "  gameframe = 42,",
  '  map = "Red Comet Remake 1.8",',
  '  playerName = "[Team]Player",',
  "  totalGameframe = 42,",
  "  date = { day = 1, hour = 0, isdst = false, min = 0, month = 1,",
  "    sec = 0, wday = 4, yday = 1, year = 2025, },",
  "}", ""
].join("\n");
const bar = zk.replace("Zero-K", "Beyond All Reason").replace(/  gameID.*\n/, "")
  .replace("isdst = false,", "").replaceAll("\n", "\r\n");

test("accepts generated metadata with optional exact title binding", () => {
  for (const [text, name, other] of [[zk, "Zero-K", "Beyond All Reason"], [bar, "Beyond All Reason", "Zero-K"]]) {
    validateMetadata(text);
    validateMetadata(text, name);
    for (const wrong of [other, name.toLowerCase(), name + " ", "", null, 1, {}]) {
      assert.throws(() => validateMetadata(text, wrong));
    }
  }
  assert.throws(() => validateMetadata(zk.replace("Zero-K", "Other"), "Other"));
  validateMetadata(zk.replace("false", "true").replace("42,", "0,"));
});

test("rejects executable constructs, invalid escapes and unconsumed input", () => {
  for (const value of ["nil", "math.huge", "1+2", "os.time()", "(function() end)()",
    "{}", "[[text]]", "'text'", '"a".."b"', '"a";x=1', '"a" --', '"a\nb"', '"a\\\nb"',
    '"\\000"', '"\\x22"', '"\\z"', '"unterminated', '"a\\"', '"a\\\\", x = print()']) {
    assert.throws(() => validateMetadata(zk.replace(/description = .*,/, "description = " + value + ",")));
  }
  for (const text of ["", null, Buffer.from(zk), "return {}", "\x1bLua" + zk, "--\n" + zk,
    zk + ";", zk + "\0", zk + "print()", zk + "return {}", zk.slice(0, -2), zk + " ".repeat(16384),
    zk.replace("quote", "\u2028"), zk.replace("quote", "\x1a"), zk.replace("quote", "\t")]) {
    assert.throws(() => validateMetadata(text));
  }
});

test("requires the writer schema and safe start-script values", () => {
  for (const [from, to] of [
    ["gameName", "constructor"], ["gameName", '["gameName"]'], ["Zero-K", "zero-k"],
    ["date =", "gameframe = 2, date ="], ["day = 1", "day = 1, day = 2"],
    ["day = 1", "day = {}"], ["month = 1", "month = 13"], ["false", "0"],
    ["42", "1e2"], ["42", "00"], ["42", "-1"], ["42", "2147483648"],
    ["Player", "Player;IsHost=1"], ["Player", "%1"], ["Red Comet", "../map"],
    ["v1.12", "v1/12"], ["date = {", "date = { extra = true,"]
  ]) assert.throws(() => validateMetadata(zk.replace(from, to)), to);
});

test("accepts flat, complete pairs in either order", () => {
  validatePairs([]);
  validatePairs(["save00000.ssf", "autosave.lua", "save00000.lua", "autosave.slsf"]);
  validatePairs(["Slot_1-a.lua", "Slot_1-a.ssf"]);
});

test("rejects orphans, ambiguity, duplicates and unapproved paths", () => {
  const pair = ["save001.lua", "save001.ssf"];
  for (const names of [null, "a.lua", [null], ["a.lua"], ["a.slsf"], [...pair, "b.ssf"],
    [...pair, ...pair], [...pair, "save001.slsf"], [...pair, "save001.ssf"],
    ["A.lua", "a.ssf"], ["a.lua", "a.ssf", "A.lua", "A.ssf"], ["a.LUA", "a.SSF"],
    [...pair, "save001.zip"], [...pair, "save001.lua.bak"]]) {
    assert.throws(() => validatePairs(names));
  }
  for (const stem of ["", "a.b", "../a", "campaign/saveFile1", "a\\b", "a:b", "nul", "COM1",
    "aux", "a%1", "a;b", "a b", "a\n", "a\0", "a".repeat(129)]) {
    assert.throws(() => validatePairs([stem + ".lua", stem + ".ssf"]));
  }
});

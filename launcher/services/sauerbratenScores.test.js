const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_SAUERBRATEN_BYTES: limit, projectSauerbratenScores: project, mergeSauerbratenScores: merge
} = require("./sauerbratenScores");

const bom = "\xef\xbb\xbf";
const a = "bestscore_mappa = [423]";
const b = '"bestscore_sp/level-2" = [0]';
const prefs = 'name "A^"B; // [\xff"\r\nbind F [echo 1; echo 2]\r\n';

test("extracts only generated aliases and normalizes line endings", () => {
  const snapshot = a + "\n" + b + "\n";
  assert.equal(project(bom + prefs + a + "\r\n" + b), snapshot);
  assert.equal(project(snapshot), snapshot);
  assert.equal(merge("", snapshot), snapshot);
  assert.equal(merge(bom, snapshot), bom + snapshot);
});

test("ignores comments, quoted strings and nested commands", () => {
  const local = prefs + "// " + a + "\nbind X [\nif (foo) [\n" + a + "\n]\n]\necho \"" + a + '"\n';
  assert.equal(project(local), "");
  assert.equal(merge(local, b), local + b + "\r\n");
});

test("restore replaces matching scores and retains local bytes and other maps", () => {
  const before = bom + prefs + a + "\r\nbestscore_other = [12]\r\nvolume 60";
  const updated = "bestscore_mappa = [250]";
  const snapshot = updated + "\n" + b;
  const expected = before.replace(a, updated) + "\r\n" + b + "\r\n";
  assert.equal(merge(before, snapshot), expected);
  assert.equal(merge(expected, snapshot), expected);
  assert.equal(merge(a, updated), updated);
  assert.equal(merge(updated, a), updated);
});

test("rejects malformed scores and ambiguous local syntax in either direction", () => {
  for (const bad of [
    a + "; exec evil", a + " // trailing", a + "\0", a + "\r" + b,
    a + "\n" + a, a + "\nbestscore_MAPPA = [1]", "alias bestscore_x 1",
    "bestscore_ = [1]", '"bestscore_../map" = [1]', '"bestscore_x//y" = [1]',
    "bestscore_$(evil) = [1]", "bestscore_x = [@evil]", "bestscore_x = [1;quit]",
    "bestscore_x = [-1]", "bestscore_x = [01]", "bestscore_x = [2147483648]",
    "bestscore_x = (exec evil)", 'name "open', "bind X [\n" + a, "foo ]"
  ]) {
    assert.throws(() => project(bad), /Sauerbraten/);
    assert.throws(() => merge(bad, b), /Sauerbraten/);
    assert.throws(() => merge("", bad), /Sauerbraten/);
  }
});

test("incoming snapshots must contain scores only", () => {
  for (const bad of ["", "\n", prefs + a, a + "\nexec evil", "// comment\n" + a]) {
    assert.throws(() => merge("", bad), /Sauerbraten/);
  }
  assert.throws(() => merge(a, "bestscore_MAPPA = [10]"));
});

test("bounds inputs and merged output", () => {
  const full = "//" + "x".repeat(limit - 2);
  assert.equal(project(full), "");
  assert.throws(() => project(full + "x"));
  const exact = Array.from({ length: 4096 }, (_, i) =>
    "bestscore_" + String(i).padStart(239, "x") + " = [1]").join("\n");
  const unterminated = exact.replace("[1]", "[10]");
  assert.equal(unterminated.length, limit);
  assert.throws(() => project(unterminated));
  assert.throws(() => merge(full, a));
  assert.throws(() => merge("", "\n".repeat(limit + 1)));
});

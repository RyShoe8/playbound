const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { selectProfile, applyHardwareDefaults } = require("./hardwareDefaults");
const { DOMParser } = require("@xmldom/xmldom");
const profiles = [
  { label: "High", minRamMB: 16000, minVramMB: 6000, dedicatedGpu: true, values: { quality: "high" } },
  { label: "Balanced", minRamMB: 8000, values: { quality: "medium" } },
];
test("XML settings round trip escaped attributes and preserve subsequent player edits", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const caption = "<&\"'>\t\n\r🎮";
  const rule = { path: "{installDir}/config.xml", params: { format: "xml", xmlRoot: "settings", xmlAttributes: { version: 1 },
    profiles: [{ label: "Balanced", values: { Video: { width: 1280, fullscreen: false, caption } } }] } };
  assert.equal((await applyHardwareDefaults(rule, { info: { dir } })).status, "created");
  const file = path.join(dir, "config.xml");
  const doc = new DOMParser().parseFromString(fs.readFileSync(file, "utf8"), "text/xml");
  assert.equal(doc.documentElement.tagName, "settings");
  assert.equal(doc.documentElement.getAttribute("version"), "1");
  const video = doc.getElementsByTagName("Video")[0];
  assert.equal(video.getAttribute("caption"), caption);
  assert.equal(video.getAttribute("width"), "1280");
  assert.equal(video.getAttribute("fullscreen"), "false");
  fs.writeFileSync(file, "<player's incomplete XML");
  assert.equal((await applyHardwareDefaults(rule, { info: { dir } })).status, "preserved");
  assert.equal(fs.readFileSync(file, "utf8"), "<player's incomplete XML");
});

test("XML rejects invalid structures and characters before creating a file", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const valid = { format: "xml", xmlRoot: "settings", profiles: [{ label: "Low", values: { Video: { width: 1280 } } }] };
  const invalid = [
    { ...valid, xmlRoot: "settings><script" }, { ...valid, xmlRoot: "xmlns" },
    { ...valid, xmlAttributes: { xmlns: "external" } },
    { ...valid, xmlAttributes: null }, { ...valid, xmlAttributes: false },
    ...[null, [], "raw XML", { bad: {} }, { bad: "\u0000" }, { bad: "\ud800" }, { bad: Infinity }, { "x:y": 1 }]
      .map(attrs => ({ ...valid, profiles: [{ label: "Low", values: { Video: attrs } }] })),
  ];
  for (const params of invalid) {
    await assert.rejects(applyHardwareDefaults({ path: "{installDir}/bad.xml", params }, { info: { dir } }), /Invalid XML/);
    assert.equal(fs.existsSync(path.join(dir, "bad.xml")), false);
  }
});
test("integrated profiles require a known physical integrated primary GPU", () => {
  const rules = [{ label: "Integrated", integratedGpu: true, values: {} }];
  for (const gpu of [undefined, {}, { isIntegrated: false, isVirtual: false }, { isIntegrated: true }, { isIntegrated: true, isVirtual: true }]) {
    assert.equal(selectProfile(rules, { primaryGpuIndex: 0, gpus: [gpu] }), null);
  }
  const hardware = { primaryGpuIndex: 1, gpus: [{ isIntegrated: false, isVirtual: false }, { isIntegrated: true, isVirtual: false }] };
  assert.equal(selectProfile(rules, hardware).label, "Integrated");
  assert.equal(selectProfile([{ ...rules[0], dedicatedGpu: true }], hardware), null);
});
test("hardware thresholds handle integrated, virtual, and unknown devices conservatively", () => {
  const hardware = { memory: { totalMB: 16000 }, primaryGpuIndex: 0, gpus: [{ vramMB: 8000, isIntegrated: false, isVirtual: false }] };
  assert.equal(selectProfile(profiles, hardware).label, "High");
  hardware.gpus[0].isIntegrated = true;
  assert.equal(selectProfile(profiles, hardware).label, "Balanced");
  hardware.gpus[0].isIntegrated = false; hardware.gpus[0].isVirtual = true;
  assert.equal(selectProfile(profiles, hardware).label, "Balanced");
  assert.equal(selectProfile(profiles, {}), null);
});
test("first launch seeds JSON and later launches preserve all player settings", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rule = { path: "{installDir}/settings.json", params: { format: "json", profiles } };
  const ctx = { info: { dir }, hardware: { memory: { totalMB: 8000 } } };
  assert.equal((await applyHardwareDefaults(rule, ctx)).profile, "Balanced");
  const file = path.join(dir, "settings.json");
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { quality: "medium" });
  fs.writeFileSync(file, "player settings even if malformed");
  assert.equal((await applyHardwareDefaults(rule, ctx)).status, "preserved");
  assert.equal(fs.readFileSync(file, "utf8"), "player settings even if malformed");
});
test("INI defaults reject injected lines before writing any settings", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rule = { path: "{installDir}/game.ini", params: { format: "ini", profiles: [{ label: "Low", values: { Graphics: { width: 1280, fullscreen: true } } }] } };
  const ctx = { info: { dir } };
  await applyHardwareDefaults(rule, ctx);
  assert.match(fs.readFileSync(path.join(dir, "game.ini"), "utf8"), /\[Graphics\]\nwidth=1280\nfullscreen=true/);
  rule.path = "{installDir}/bad.ini";
  rule.params.profiles[0].values.Graphics.width = "1280\nother=1";
  await assert.rejects(applyHardwareDefaults(rule, ctx), /Invalid INI/);
  assert.equal(fs.existsSync(path.join(dir, "bad.ini")), false);
});

test("unsafe and unresolved settings paths never create files", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const target of ["relative.json", "{installDir}/../escaped.json", "{unknown}/settings.json"]) {
    await assert.rejects(applyHardwareDefaults({ path: target, params: { format: "json", profiles } }, { info: { dir }, hardware: { memory: { totalMB: 8000 } } }), /Unsafe/);
  }
});

test("linked settings directories are not seeded", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outside = path.join(dir, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(dir, "linked"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(applyHardwareDefaults({ path: "{installDir}/linked/settings.json", params: { format: "json", profiles } }, { info: { dir }, hardware: { memory: { totalMB: 8000 } } }), /Unsafe/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test("concurrent first launches preserve the exclusively created settings", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-tuning-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rule = { path: "{installDir}/settings.json", params: { format: "json", profiles } };
  const ctx = { info: { dir }, hardware: { memory: { totalMB: 8000 } } };
  const outcomes = await Promise.all([applyHardwareDefaults(rule, ctx), applyHardwareDefaults(rule, ctx)]);
  assert.deepEqual(outcomes.map(o => o.status).sort(), ["created", "preserved"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "settings.json"))), { quality: "medium" });
});

test("integrated GPU presets only match a known physical integrated adapter", () => {
  const low = [{label: "Integrated", integratedGpu: true}];
  const choose = gpu => selectProfile(low, {gpus: [gpu], primaryGpuIndex: 0});
  assert.equal(choose({isIntegrated:true, isVirtual:false}), low[0]);
  for (const gpu of [{}, {isIntegrated:true}, {isIntegrated:false, isVirtual:false}, {isIntegrated:true, isVirtual:true}]) {
    assert.equal(choose(gpu), null);
  }
});

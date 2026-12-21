"use strict";
const { runtime, games } = require("./windowsJava.json");
const native = require("./windowsNative.json").filter(p => !p.candidate);
const catalog = require("./games.json");
const packages = [
  ["jre.zip", runtime.url, runtime.sha256, null, null, "Private Java runtime"],
  ...games.concat(native).map((p) => [
    p.extractor ? p.mod + ".archive" : p.exe ? p.mod + ".zip" : p.slug + ".jar",
    p.url,
    p.sha256.toLowerCase(),
    null,
    null,
    catalog[p.slug].title,
  ]),
  ...Array.from(new Map(native.filter(p => p.extractor).map(p => [p.extractor.sha256,p.extractor])).values(), extractor => [
    "reader-" + extractor.sha256.slice(0,12) + ".msi", extractor.url, extractor.sha256.toLowerCase(), null, null, "Server archive reader",
  ]),
  ...native.filter(p => p.dotnet).map(({mod,dotnet}) => [
    mod + "-dotnet.zip", dotnet.url, dotnet.sha256.toLowerCase(), null, null, "Private .NET runtime",
  ]),
  ...native.filter(p => p.content).map(({content}) => [
    "minetest-game.zip", content.url, content.sha256.toLowerCase(), null, null, "Minetest Game",
  ]),
];
// Orbit retrieves these from the signed service manifest to keep Lightsail
// user data below its size limit. Local preparation uses the launcher cache.
const components = native.flatMap(p => (p.wheels || []).map(w => [
  "pique-" + w.name + ".whl", w.url, w.sha256, null, null, "OpenSpades · " + w.name,
]));
const rules = games.concat(native).flatMap(({ slug, mod, port, exe }) =>
  require("./gamePorts").endpoints(slug, port).map((endpoint) => ({
    slug: mod || slug,
    ...endpoint,
    program: exe
      ? "strategy-" + mod + "\\" + exe.replaceAll("/", "\\")
      : "java-servers\\" + runtime.folder + "\\bin\\java.exe",
  })),
);
module.exports = { packages, components, rules };

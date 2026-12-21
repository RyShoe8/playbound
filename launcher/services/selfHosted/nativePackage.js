"use strict";
const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const run = require("node:util").promisify(
  require("node:child_process").execFile,
);
const strategy = require("./windowsStrategy.json");
const packages = [
  [
    "oa.zip",
    "https://downloads.sourceforge.net/project/oarena/openarena-0.8.8.zip",
    "5a8faf7f5b51f351b0a1618c06b6b98a5f1a6758f1d39818de2c87df2a0bac4a",
    [
      "--strip-components",
      "1",
      "openarena-0.8.8/baseoa",
      "openarena-0.8.8/COPYING",
    ],
  ],
  [
    "omega.zip",
    "https://github.com/Bishop-333/OmegA-engine/releases/download/v3.4.2/omega-engine-windows-x86_64.zip",
    "406dffbadfdf0ad6045ac7ba0fac90fca72b59272c32caf2c46139d3f9d65842",
    ["omega.exe", "SDL3.dll"],
  ],
  [
    "tee.zip",
    "https://github.com/teeworlds/teeworlds/releases/download/0.7.5/teeworlds-0.7.5-win64.zip",
    "83cd75884a0e8339b4910da1bfe4d737af794d35600cd065e7c2222750b37585",
    [
      "--strip-components",
      "1",
      ...[
        "teeworlds_srv.exe",
        "license.txt",
        "data/maps/license.txt",
        ...require("./games.json").teeworlds.maps.map(
          (m) => "data/maps/" + m + ".map",
        ),
      ].map((f) => "teeworlds-0.7.5-win64/" + f),
    ],
  ],
  [
    "ddnet.zip",
    "https://ddnet.org/downloads/DDNet-20.2-win64.zip",
    "a70385dbe0663b8cf3a4dd49ed3ee83e727d8e6ca8ff110a18cbad485e798dd2",
    [
      "--strip-components",
      "1",
      ...[
        "DDNet-Server.exe",
        "libcurl.dll",
        "libwinpthread-1.dll",
        "libssp-0.dll",
        "sqlite3.dll",
        "zlib1.dll",
        "license.txt",
        "data/announcement.txt",
        "data/censorlist.txt",
        "data/wordlist.txt",
        "data/maps/license.txt",
        "data/maps/Tutorial.map",
        "data/maps/LearnToPlay.map",
        "data/maps/Gold Mine.map",
        "data/maps/Sunny Side Up.map",
        "data/maps/Tsunami.map",
        "data/maps/coverage.map",
      ].map((f) => "DDNet-20.2-win64/" + f),
    ],
    "ddnet",
  ],
];
async function verify(file, expected) {
  const hash = createHash("sha256");
  for await (const block of createReadStream(file)) hash.update(block);
  if (hash.digest("hex") !== expected)
    throw Object.assign(
      Error("Game package failed verification. Check " + path.basename(file)),
      { code: "PACKAGE_DIGEST" },
    );
}
async function ensureSpace(root, programFiles, stat = fs.statfs) {
  const sameDrive =
    path.win32.parse(root).root.toLowerCase() ===
    path.win32.parse(programFiles).root.toLowerCase();
  for (const [dir, mb] of sameDrive
    ? [[root, 24500]]
    : [
        [root, 8300],
        [programFiles, 16200],
      ]) {
    const { bavail, bsize } = await stat(dir);
    if (bavail * bsize < mb * 1024 * 1024)
      throw Error(
        "Free at least " +
          mb +
          " MB on " +
          path.win32.parse(dir).root +
          " for staging and recovery, then retry.",
      );
  }
}

// Keep a verified copy until its replacement has also passed the digest check.
async function ensurePackage(file, hash, download) {
  try {
    await verify(file, hash);
    return;
  } catch (e) {
    if (e.code !== "ENOENT" && e.code !== "PACKAGE_DIGEST") throw e;
  }
  const temp = await fs.mkdtemp(path.join(path.dirname(file), "download-"));
  const partial = path.join(temp, path.basename(file));
  try {
    await download(partial);
    await verify(partial, hash);
    await fs.rename(partial, file);
  } finally {
    await fs.rm(partial, { force: true });
    await fs.rmdir(temp);
  }
}
async function prepare(root, progress) {
  const game = path.join(root, "pilot", "game");
  const sys = path.join(process.env.SystemRoot, "System32");
  await ensureSpace(root, process.env.ProgramFiles);
  await fs.mkdir(game, { recursive: true });
  for (const [name, url, hash, files, subdir, label] of [
    ...packages,
    ...require("./windowsServers").packages,
    ...require("./windowsServers").components,
    ...strategy.map((p) => [p.mod + ".zip", p.url, p.sha256, null]),
  ]) {
    const file = path.join(files ? root : game, name);
    await ensurePackage(file, hash, async (tmp) => {
      progress(
        "Downloading " +
          (!files
            ? label || require("./games.json")[
                strategy.find((p) => p.mod + ".zip" === name).slug
              ].title
            : name === "oa.zip"
              ? "OpenArena (425 MB)"
              : name === "tee.zip"
                ? "Teeworlds server"
                : name === "ddnet.zip"
                  ? "DDNet server"
                  : "OmegA engine"),
      );
      await run(
        path.join(sys, "curl.exe"),
        [
          "-q",
          "-fsSL",
          "--proto",
          "=https",
          "--max-time",
          "900",
          "-o",
          tmp,
          url,
        ],
        { windowsHide: true },
      );
    });
    // The signed service checks each ZIP again before expanding it under Program Files.
    if (!files) continue;
    progress("Extracting " + name);
    const dest = subdir ? path.join(game, subdir) : game;
    await fs.mkdir(dest, { recursive: true });
    await run(path.join(sys, "tar.exe"), ["-xf", file, "-C", dest, ...files], {
      windowsHide: true,
    });
  }
}
module.exports = { packages, prepare, verify, ensurePackage, ensureSpace };

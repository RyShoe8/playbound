"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

// The external publisher installs the runtime and imports original media.
// Only those editions can substitute that setup for a desktop base install.
function mediaRecipe(edition) {
  const config = edition?.installConfig;
  const installer = config?.playbound_installer;
  const rule = installer?.fixes?.javaClasspath;
  if (edition?.installMethod !== "external_installer" || installer?.kind || installer?.requiresBaseDir ||
      config?.external_installer?.requiredGameSlug || !/^https:\/\//.test(config?.external_installer?.url || "") ||
      rule?.originalMedia !== true || !Array.isArray(rule.targets) || !rule.targets.length) return null;
  return rule;
}

function targetFor(rule, platform, arch) {
  const rows = Array.isArray(rule?.targets) ? rule.targets.filter(t => t?.platform === platform && t.arch === arch) : [];
  const target = rows?.[0];
  if (rows.length !== 1 || !/^[a-f0-9]{64}$/.test(target.digest) ||
      !/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(target.mainClass) ||
      !/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,130}\.jar$/.test(rule.jar) ||
      !Number.isInteger(rule.javaMajor) || rule.javaMajor < 17 || rule.javaMajor > 30) {
    throw Error("No reviewed Java package matches this platform. Use the publisher’s launcher.");
  }
  return target;
}

async function regular(root, file, maxSize) {
  const full = path.join(root, file);
  const stat = await fs.promises.lstat(full);
  if (!stat.isFile() || stat.size === 0 || stat.size > maxSize || await fs.promises.realpath(full) !== full) {
    throw Error("Unexpected file in the Java installation. Select a clean, extracted copy.");
  }
  return full;
}

// Pin the entire ordered classpath, including native libraries. Read only
// the list of relative JAR names as data. Never execute the setup script or
// forward its options, environment, shell substitutions or redirects.
async function distribution(root, jar, platform) {
  const wrapper = await regular(root, platform === "win32" ? "launch.bat" : "launch", 65536);
  const text = await fs.promises.readFile(wrapper, "utf8");
  const groups = [...text.matchAll(/ -cp "([^"\r\n]+)"/g)];
  if (groups.length !== 1) throw Error("Cannot identify this package’s Java libraries.");
  const list = groups[0][1].split(platform === "win32" ? ";" : ":");
  if (list.length > 200 || !list.includes(jar) || new Set(list).size !== list.length ||
      list.some(f => f !== jar && !/^libs\/[A-Za-z0-9][\w.+-]{0,180}\.jar$/.test(f))) {
    throw Error("Unexpected Java classpath. Select the original game package.");
  }
  const hash = createHash("sha256");
  for (const name of list) {
    const file = await regular(root, name, 256 * 1024 * 1024);
    const content = createHash("sha256");
    for await (const chunk of fs.createReadStream(file)) content.update(chunk);
    hash.update(name + "\0" + content.digest("hex") + "\n");
  }
  return { digest: hash.digest("hex"), list };
}

async function graphics(root) {
  // Respect the player's selection without sourcing a shell file.
  const conf = await regular(root, "launch.conf", 65536).catch(() => null);
  const env = { __GL_THREADED_OPTIMIZATIONS: "0" };
  if (conf) {
    const value = /^GPU_PREFERENCE=([012])\s*$/m.exec(await fs.promises.readFile(conf, "utf8"))?.[1];
    if (value === "1") return { ...env, DRI_PRIME: "1", __NV_PRIME_RENDER_OFFLOAD: "1", __GLX_VENDOR_LIBRARY_NAME: "nvidia" };
    if (value === "2") return { ...env, DRI_PRIME: "pci-0000_00_02_0", __NV_PRIME_RENDER_OFFLOAD: "0",
      MESA_LOADER_DRIVER_OVERRIDE: "iris:crocus", MESA_LOADER_DRIVER_OVERRIDE_AMD: "radeonsi" };
  }
  return env;
}

async function prepare(exe, rule, platform = process.platform, arch = process.arch) {
  const target = targetFor(rule, platform, arch);
  if (path.basename(exe) !== rule.jar) throw Error("Select the game folder containing " + rule.jar + ".");
  const root = await fs.promises.realpath(path.dirname(exe));
  if (root.slice(path.parse(root).root.length).includes(platform === "win32" ? ";" : ":")) {
    throw Error("Move this Java package to a folder without a classpath separator.");
  }
  const { digest, list } = await distribution(root, rule.jar, platform).catch(err => {
    if (err.code === "ENOENT") throw Error("Missing Java game files. Select the complete extracted folder, including its libraries.");
    throw err;
  });
  if (digest !== target.digest) throw Error("The Java game or its libraries changed. Check the package version before playing.");
  const home = path.join(root, "jdk" + rule.javaMajor, platform === "darwin" ? "Contents/Home" : "");
  let bin;
  try {
    if (await fs.promises.realpath(home) !== home) throw Error("Unexpected runtime folder");
    const release = await fs.promises.readFile(await regular(home, "release", 65536), "utf8");
    if (Number(/^JAVA_VERSION="(\d+)(?:\.|")/m.exec(release)?.[1]) !== rule.javaMajor) throw Error("Wrong Java version");
    bin = await regular(home, platform === "win32" ? "bin/javaw.exe" : "bin/java", 32 * 1024 * 1024);
    await fs.promises.access(bin, fs.constants.X_OK);
  } catch {
    throw Error("Complete the publisher’s first launch to install Java " + rule.javaMajor + " in this game folder. Then select that folder again.");
  }
  return { bin, env: platform === "linux" && target.joml ? await graphics(root) : {}, args: [
    ...(platform === "darwin" && target.firstThread ? ["-XstartOnFirstThread"] : []),
    ...(target.joml ? ["-Djoml.fastmath", "-Djoml.sinLookup", "-Djoml.useMathFma"] : []),
    "--add-opens", "java.base/java.util=ALL-UNNAMED", "--add-exports", "java.base/jdk.internal.misc=ALL-UNNAMED",
    "--enable-native-access=ALL-UNNAMED", "-cp", list.join(platform === "win32" ? ";" : ":"), target.mainClass,
    "-Xmx2G", ...(platform === "darwin" ? [] : ["-ea"]),
  ] };
}

module.exports = { mediaRecipe, targetFor, distribution, prepare };

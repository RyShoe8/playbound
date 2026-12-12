"use strict";

const fs = require("fs");
const path = require("path");
const { expandPath } = require("./launchFixes/catalogFixes");

/** Catalog order is deliberate: first matching tested profile wins. Unknown hardware never qualifies. */
function selectProfile(profiles, hardware) {
  const ram = hardware?.memory?.totalMB;
  const gpu = hardware?.gpus?.[hardware?.primaryGpuIndex];
  return (profiles || []).find(p => {
    if (p.minRamMB != null && (!Number.isFinite(ram) || ram < p.minRamMB)) return false;
    if (p.minVramMB != null && (!Number.isFinite(gpu?.vramMB) || gpu.vramMB < p.minVramMB)) return false;
    if (p.dedicatedGpu && (!gpu || gpu.isIntegrated !== false || gpu.isVirtual !== false)) return false;
    if (p.integratedGpu && (!gpu || gpu.isIntegrated !== true || gpu.isVirtual !== false)) return false;
    return true;
  }) || null;
}

/** Seed a missing settings file only. Existing settings, even malformed ones, belong to the player. */
async function applyHardwareDefaults(rule, ctx) {
  if (typeof rule.path !== "string" || rule.path.split(/[\\/]/).includes("..")) throw new Error("Unsafe hardware settings path");
  const paths = expandPath(rule.path, {
    platform: ctx.platform, roots: ctx.roots,
    exeDir: ctx.info?.exe ? path.dirname(ctx.info.exe) : null,
    installDir: ctx.info?.dir,
  });
  const file = paths[0];
  if (!file) return { status: "preserved" };
  if (!path.isAbsolute(file) || /[{}%]/.test(file)) throw new Error("Unsafe hardware settings path");
  // lstat also sees dangling links; never seed through a linked parent directory.
  for (let parent = path.dirname(file); ; parent = path.dirname(parent)) {
    const stat = fs.lstatSync(parent, { throwIfNoEntry: false });
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error("Unsafe hardware settings directory");
    if (path.dirname(parent) === parent) break;
  }
  if (fs.lstatSync(file, { throwIfNoEntry: false })) return { status: "preserved" };
  const profile = selectProfile(rule.params?.profiles, ctx.hardware);
  if (!profile) return { status: "no-match" };
  const values = profile.values;
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Invalid hardware defaults");
  let body;
  if (rule.params.format === "ini") {
    body = Object.entries(values).map(([section, entries]) => {
      if (!/^[A-Za-z0-9_ .-]+$/.test(section) || !entries || typeof entries !== "object" || Array.isArray(entries)) throw new Error("Invalid INI section");
      const lines = Object.entries(entries).map(([key, value]) => {
        if (!/^[A-Za-z0-9_.-]+$/.test(key) || !["string", "number", "boolean"].includes(typeof value) || /[\r\n\0]/.test(String(value))) throw new Error("Invalid INI setting");
        return `${key}=${value}`;
      });
      return `[${section}]\n${lines.join("\n")}\n`;
    }).join("\n");
  } else if (rule.params.format === "json") {
    body = JSON.stringify(values, null, 2) + "\n";
  } else throw new Error("Unknown hardware settings format");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.writeFileSync(file, body, { encoding: "utf8", flag: "wx" }); }
  catch (error) { if (error.code === "EEXIST") return { status: "preserved" }; throw error; }
  return { status: "created", profile: profile.label };
}

module.exports = { selectProfile, applyHardwareDefaults };

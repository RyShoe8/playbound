"use strict";

/**
 * Files a game needs that PlayBound cannot ship or download for the player.
 *
 * Some engines run on data the player has to bring: Gallean needs a
 * `.galleanpack` asset pack built from Disciples II art. The catalog names the
 * file (`fixes.requiredFiles`), the page where players get it and the folder it
 * goes in. Before launch the launcher checks for it. If it is missing, the
 * launcher looks in the player's Downloads folder, installs what it finds
 * there (unpacking a .zip), and otherwise offers the download page or a file
 * picker. PlayBound never fetches the file itself.
 *
 * Rule shape (validated by platform/src/lib/launchFixes.ts):
 *   { id, label, description?, fileName (regex), searchDirs (per platform),
 *     dest (per platform), downloadName? (regex), pageUrl?, platforms?, editions? }
 */

const fs = require("fs");
const path = require("path");
const catalogFixes = require("./catalogFixes");

const PARTIAL_DOWNLOAD = /\.(crdownload|part|partial|download|tmp)$/i;
const MAX_SEARCH_DEPTH = 4;

function asList(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function regex(value) {
  try {
    return value ? new RegExp(String(value), "i") : null;
  } catch {
    return null;
  }
}

/** The rules that apply to this platform and edition. */
function rulesFor(fixes, { platform = process.platform, editionSlug = null } = {}) {
  return asList(fixes?.requiredFiles).filter((rule) =>
    rule && typeof rule === "object" && regex(rule.fileName) &&
    catalogFixes.applies(rule, { platform, editionSlug }));
}

function expandAll(value, ctx) {
  return asList(catalogFixes.forPlatform(value, ctx.platform)).flatMap((p) => catalogFixes.expandPath(p, ctx));
}

/** Files directly in `dir` whose names match. */
function matchingFiles(dir, pattern, exists = fs) {
  try {
    return exists.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && pattern.test(entry.name) && !PARTIAL_DOWNLOAD.test(entry.name))
      .map((entry) => path.join(dir, entry.name));
  } catch {
    return [];
  }
}

/** Where the game already has the file, or null. */
function findInstalled(rule, ctx, fsImpl = fs) {
  const pattern = regex(rule.fileName);
  for (const dir of expandAll(rule.searchDirs ?? rule.dest, ctx)) {
    const hit = matchingFiles(dir, pattern, fsImpl).find((file) => {
      try { return fsImpl.statSync(file).size > 0; } catch { return false; }
    });
    if (hit) return hit;
  }
  return null;
}

/** The newest finished download matching the rule, or null. */
function findDownload(rule, downloadsDir, fsImpl = fs) {
  if (!downloadsDir) return null;
  const pattern = regex(rule.downloadName) || regex(rule.fileName);
  const candidates = matchingFiles(downloadsDir, pattern, fsImpl)
    .map((file) => {
      try {
        const st = fsImpl.statSync(file);
        return st.size > 0 ? { file, mtime: st.mtimeMs } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime);
  return candidates[0]?.file || null;
}

/** First file under `dir` (a few levels deep) whose name matches. */
function findInTree(dir, pattern, depth = 0) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (entry.isFile() && pattern.test(entry.name)) return path.join(dir, entry.name);
  }
  if (depth >= MAX_SEARCH_DEPTH) return null;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const hit = findInTree(path.join(dir, entry.name), pattern, depth + 1);
    if (hit) return hit;
  }
  return null;
}

async function moveOrCopy(from, to) {
  try {
    await fs.promises.rename(from, to);
  } catch (err) {
    if (err?.code !== "EXDEV") throw err;
    await fs.promises.copyFile(from, to);
    await fs.promises.rm(from, { force: true });
  }
}

/**
 * Put `source` (the file itself, or a .zip holding it) into the rule's
 * destination. The player's own download is left where it was.
 */
async function install(rule, source, ctx) {
  const pattern = regex(rule.fileName);
  const dest = expandAll(rule.dest, ctx)[0];
  if (!dest) throw new Error(`No folder is configured for the ${rule.label || "required file"} on this system.`);
  await fs.promises.mkdir(dest, { recursive: true });
  const staging = path.join(dest, `.playbound-staging-${process.pid}-${Date.now()}`);
  await fs.promises.mkdir(staging, { recursive: true });
  try {
    let file;
    if (pattern.test(path.basename(source))) {
      file = path.join(staging, path.basename(source));
      await fs.promises.copyFile(source, file);
    } else if (/\.zip$/i.test(source)) {
      if (typeof ctx.extractZip !== "function") throw new Error("This launcher cannot unpack the download.");
      await ctx.extractZip(source, staging);
      file = findInTree(staging, pattern);
      if (!file) throw new Error(`${path.basename(source)} does not contain the ${rule.label || "required file"}.`);
    } else {
      throw new Error(`${path.basename(source)} is not the ${rule.label || "required file"}.`);
    }
    const target = path.join(dest, path.basename(file));
    await fs.promises.rm(target, { force: true });
    await moveOrCopy(file, target);
    return target;
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Make sure every required file is in place before launch.
 *
 * ctx: { platform, editionSlug, exeDir, installDir, downloadsDir, title,
 *        ask(options) -> {response}, openUrl(url), pickFile(rule) -> path|null,
 *        extractZip(zip, dir), onStatus?(text) }
 * Resolves { ok: true } to go on with the launch, or { ok: false, note } when
 * the player still has to fetch the file.
 */
async function ensure(fixes, ctx) {
  const platform = ctx.platform || process.platform;
  const pathCtx = { platform, exeDir: ctx.exeDir, installDir: ctx.installDir };
  for (const rule of rulesFor(fixes, { platform, editionSlug: ctx.editionSlug })) {
    if (findInstalled(rule, pathCtx)) continue;
    const label = rule.label || "required file";
    const download = findDownload(rule, ctx.downloadsDir);
    let source = download;
    if (!source) {
      const buttons = [rule.pageUrl ? "Open download page" : null, "Choose file…", "Cancel"].filter(Boolean);
      const answer = await ctx.ask({
        type: "question",
        tone: "question",
        eyebrow: ctx.title || "PlayBound",
        title: `${ctx.title || "This game"} needs the ${label}`,
        message: `${ctx.title || "This game"} needs the ${label}`,
        detail: [
          rule.description,
          rule.pageUrl
            ? `Download it from the page below, then press Play again. PlayBound finds it in your Downloads folder and puts it where the game looks.`
            : `Choose the file and PlayBound puts it where the game looks.`,
        ].filter(Boolean).join("\n\n"),
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
      });
      const choice = buttons[answer?.response] || "Cancel";
      if (choice === "Open download page") {
        await ctx.openUrl(rule.pageUrl);
        return { ok: false, note: `Download the ${label}, then press Play again. PlayBound will set it up from your Downloads folder.` };
      }
      if (choice !== "Choose file…") return { ok: false, note: `${ctx.title || "The game"} can't start without the ${label}.` };
      source = await ctx.pickFile(rule);
      if (!source) return { ok: false, note: `${ctx.title || "The game"} can't start without the ${label}.` };
    }
    ctx.onStatus?.(`Setting up the ${label}…`);
    const installed = await install(rule, source, { ...pathCtx, extractZip: ctx.extractZip });
    console.log(`[required-file] ${rule.id}: installed ${installed} from ${source}`);
  }
  return { ok: true };
}

module.exports = { ensure, findDownload, findInstalled, install, rulesFor };

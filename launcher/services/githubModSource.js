"use strict";
const fs = require("node:fs");
const path = require("node:path");

// Keep the existing branch-archive folder layout while fetching immutable bytes.
// This matters for updates: player-edited files must stay at the same paths.
function sourceArchiveRoot(repo, branch) {
  const name = `${String(repo).split("/").pop()}-${String(branch).replace(/\//g, "-")}`;
  if (!name || /[<>:"\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name) || name.length > 240) {
    throw new Error("Unsupported GitHub source archive folder name");
  }
  return name;
}

async function resolveGithubModSource(repo, headers, fetcher = fetch) {
  const response = await fetcher(`https://api.github.com/repos/${repo}`, { headers });
  if (!response.ok) throw new Error(`GitHub API ${response.status} for ${repo}`);
  const metadata = await response.json();
  const branch = metadata.default_branch || "master";
  const root = sourceArchiveRoot(repo, branch);
  const commitResponse = await fetcher(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`, { headers });
  if (!commitResponse.ok) throw new Error(`Could not pin GitHub mod revision (${commitResponse.status})`);
  const { sha } = await commitResponse.json();
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid GitHub mod revision");
  return {
    url: `https://github.com/${repo}/archive/${sha}.zip`,
    name: `source-${sha}.zip`,
    version: `git:${sha}`,
    sourceArchiveRoot: root,
  };
}

function normalizeGithubModSource(dir, root) {
  if (typeof root !== "string" || !root || root === "." || root === ".." || /[<>:"/\\|?*\x00-\x1f]/.test(root) || /[. ]$/.test(root)) {
    throw new Error("Unsafe GitHub source archive root");
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  if (entries.length !== 1 || !entries[0].isDirectory() || entries[0].isSymbolicLink()) {
    throw new Error("GitHub source archive must contain one directory");
  }
  if (entries[0].name !== root) fs.renameSync(path.join(dir, entries[0].name), path.join(dir, root));
}

module.exports = { resolveGithubModSource, normalizeGithubModSource };

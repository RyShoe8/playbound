import { forgeGames, machineGames } from "./hostGames.js";

/**
 * What a game needs on an owner's own machine, and whether its server has really run there.
 *
 * "Tested" means the real server started, restarted, saved and stopped. It says nothing about a
 * player joining. The records are docs/hosting-integration-status.md for Ubuntu, and the runs on a
 * Windows 11 PC on December 22, 2026: every game that Forge installs itself, 18 Steam servers,
 * Renegade X and Firestorm. Add a game only when its real server has run, never because a
 * stand-in passed.
 */
const ubuntuTested = new Set(["renegade-x", "firestorm", "bombsquad"]);
const windowsUnfinished = new Set(["ark-survival-evolved", "7-days-to-die"]);

/** @returns {"tested"|"unconfirmed"|null} null when the game doesn't run on that system. */
export function testedOn(id, system) {
  const spec = machineGames[id];
  const extra = Object.hasOwn(forgeGames, id);
  let passed;
  if (!spec) return null;
  if (system === "windows") {
    if (!spec.windows && !spec.windowsPrepared) return null;
    passed = spec.windows || (!extra && spec.steam && !windowsUnfinished.has(id));
  } else {
    if (extra && !spec.ubuntuBundle) return null;
    passed = ubuntuTested.has(id) || (!extra && !spec.steam && !spec.requiresData);
  }
  return passed ? "tested" : "unconfirmed";
}

export function gameNeeds(id) {
  const spec = machineGames[id];
  const extra = [];
  if (spec.steam?.key) extra.push(spec.steam.key.name);
  if (spec.requiresData) extra.push("Your own game files");
  else if (spec.ownerFolder) extra.push("On Windows, the server files from " + (spec.steam?.totem || !spec.steam ? "its maker" : "Steam"));
  return {
    id,
    title: spec.title,
    memoryGB: spec.steam?.memoryGB ?? null,
    diskGB: spec.steam?.diskGB ?? null,
    players: spec.max ?? 16,
    extra,
    ubuntu: testedOn(id, "ubuntu"),
    windows: testedOn(id, "windows"),
  };
}

export const allNeeds = () =>
  Object.keys(machineGames)
    .map(gameNeeds)
    .filter((row) => row.ubuntu || row.windows)
    .sort((a, b) => a.title.localeCompare(b.title));

/** The line under a chosen game. */
export function testedLine(id, system) {
  const result = testedOn(id, system);
  if (!result) return "";
  const where = system === "windows" ? "Windows" : "Ubuntu";
  return result === "tested"
    ? "Tested on " + where + ": the server starts, restarts, saves and stops."
    : "Not confirmed on " + where + " yet. We have no record of its server passing a full test there, so try it before you invite friends.";
}

const words = { tested: "Tested", unconfirmed: "Not confirmed" };

/** A closed table of every game. `caps` marks what this machine is too small for. */
export function mountNeeds(host, caps) {
  const doc = host.ownerDocument;
  const add = (parent, name, text) => {
    const node = doc.createElement(name);
    if (text != null) node.textContent = text;
    parent.append(node);
    return node;
  };
  const box = add(host, "details");
  box.className = "hp-needs";
  add(box, "summary", "What each game needs");
  // Hundreds of cells, so draw them only for someone who looks.
  box.addEventListener("toggle", () => {
    if (!box.open || box.querySelector("table")) return;
    add(box, "p", "Tested means the real server started, restarted, saved and stopped. It doesn’t mean a friend has joined it. Not confirmed means we have no record of it passing yet. Memory and disk are estimates for one server.");
    const frame = add(box, "div");
    frame.className = "hp-needs-scroll";
    frame.tabIndex = 0;
    frame.setAttribute("role", "region");
    frame.setAttribute("aria-label", "What each game needs");
    const table = add(frame, "table");
    const head = add(add(table, "thead"), "tr");
    for (const name of ["Game", "Ubuntu", "Windows", "Memory", "Disk", "Players", "You also need"]) add(head, "th", name).scope = "col";
    const body = add(table, "tbody");
    for (const row of allNeeds()) {
      const line = add(body, "tr");
      add(line, "th", row.title).scope = "row";
      for (const system of ["ubuntu", "windows"]) {
        const cell = add(line, "td", words[row[system]] ?? "Not available");
        cell.className = "hp-" + (row[system] ?? "none");
      }
      const small = caps?.totalMB && row.memoryGB && caps.totalMB / 1024 < row.memoryGB * 0.9;
      add(line, "td", row.memoryGB ? row.memoryGB + " GB" + (small ? " (more than this machine has)" : "") : "Not measured");
      add(line, "td", row.diskGB ? row.diskGB + " GB" : "Not measured");
      add(line, "td", "Up to " + row.players);
      add(line, "td", row.extra.join(", ") || "Nothing");
    }
  });
  return box;
}

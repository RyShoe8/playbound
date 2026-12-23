import type { arenaAudit } from "./arenaAudit";
import { plans, availableForNewServer } from "./arenaPolicy";
import type { MachineReadiness } from "../selfHosted/machineReadiness";

export type ArenaRow = Awaited<
  ReturnType<typeof arenaAudit>
>["view"]["rows"][number];
type Machine = MachineReadiness["rows"][number];
export type HostingRow = {
  key: string;
  slug: string;
  title: string;
  name: string;
  arena?: ArenaRow;
  machine?: Machine;
};

export function included(row: ArenaRow, plan: (typeof plans)[number]) {
  return availableForNewServer(
    row,
    plan,
    row.eligible && row.coverage.includes(plan),
  );
}

export function access(r: ArenaRow) {
  if (!r.minimum) return "Unassigned";
  if (r.availability === "disabled") return "Disabled";
  if (r.availability === "existing") return "Existing only";
  if (!r.eligible) return "Unavailable";
  const tiers = plans.filter((p) => included(r, p));
  if (!tiers.length) return "No matching package";
  if (tiers.length === 3) return "Basic and up";
  return tiers.join(" + ");
}

export function issue(r: ArenaRow) {
  return (
    (!!r.minimum && (!r.eligible || access(r) === "No matching package")) ||
    !r.ready ||
    (r.saved > 0 && !r.minimum)
  );
}

export function status(r: ArenaRow) {
  if (!r.ready) return r.reason;
  if (!r.verified) return "Test required";
  if (!r.visible) return "Edition hidden";
  if (!r.published)
    return r.publication === "ready"
      ? "Awaiting release"
      : r.publication === "published"
        ? "Support disabled"
        : r.publication;
  return r.rental ? "Ready" : "No rental support";
}

// Exact option keys only. A machine package never grants Arena access or a
// matching result to the base game, another edition or a similarly named mod.
export function hostingRows(
  arena: ArenaRow[],
  machines: Machine[],
): HostingRow[] {
  const rows = new Map<string, HostingRow>();
  const titles = new Map(arena.map((r) => [r.slug, r.title]));
  for (const a of arena) {
    rows.set(a.key, {
      key: a.key,
      slug: a.slug,
      title: a.title,
      name: a.name,
      arena: a,
    });
  }
  for (const m of machines) {
    const [slug, ed] = m.key.split(":");
    const row = rows.get(m.key) ?? {
      key: m.key,
      slug,
      title: titles.get(slug) ?? slug.replaceAll("-", " "),
      name: ed === "base" ? "Base game" : m.title,
    };
    rows.set(m.key, { ...row, machine: m });
  }
  return Array.from(rows.values()).sort(
    (a, b) =>
      a.title.localeCompare(b.title) ||
      a.slug.localeCompare(b.slug) ||
      Number(b.key.endsWith(":base")) - Number(a.key.endsWith(":base")) ||
      a.name.localeCompare(b.name),
  );
}

export function hostingCsv(rows: HostingRow[], images: string[]) {
  const quote = (s = "") =>
    '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  return [
    [
      "Game",
      "Option",
      "Key",
      "Arena access",
      "VPS status",
      "Recipe",
      "Forge / Orbit Ubuntu",
      "Forge / Orbit Windows",
      "Mapping",
      ...images,
    ],
    ...rows.map(({ title, name, key, arena: a, machine: m }) => [
      title,
      name,
      key,
      a ? access(a) : "No Arena entry",
      a ? status(a) : "—",
      m?.recipe ?? a?.recipe ?? "",
      m?.ubuntu ?? "—",
      m?.windows ?? "—",
      m ? (m.mapped ? "Matched" : "Check mapping") : "—",
      ...images.map((_, i) => m?.tests?.[i] ?? "—"),
    ]),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
}

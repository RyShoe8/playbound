import Link from "next/link";
import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
export async function DedicatedReadiness({ slug }: { slug: string }) {
  if (process.env.ARENA_STATUS_LEGACY === "1") return null;
  const { rows, at, region } = await loadServerInventory();
  const options = rows.filter((r) => r.slug === slug);
  if (!options.length) return null;
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="font-bold">
          Dedicated server
          {options.every((r) => r.edition) ? " · Edition only" : ""}
        </h2>
        <p className="text-sm text-muted-foreground">
          {region} ·{" "}
          {at
            ? new Date(at).toLocaleString("en-US", { timeZone: "UTC" }) + " UTC"
            : "No recent VPS reading"}{" "}
          · Client installation is checked separately.
        </p>
      </div>
      {options.map((r) => (
        <div
          key={r.key}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm"
        >
          <div>
            <strong>{r.name}</strong> ·{" "}
            <span
              className={r.verified ? "text-emerald-500" : "text-amber-500"}
            >
              {r.ready && !r.verified ? "Startup test required" : r.reason}
            </span>
            <p>
              {r.recipe} ·{" "}
              {r.archived
                ? "Archive available"
                : r.installed
                  ? "Installed"
                  : r.installed === false
                    ? "Not installed"
                    : "Installation unknown"}{" "}
              · {r.version || "Version unknown"}
            </p>
            <p className="text-muted-foreground">
              {r.testLabel} {r.testedAt?.slice(0, 10)} · {r.publication}
            </p>
          </div>
          <Link
            className="rounded-lg border border-border px-3 py-2 hover:bg-secondary"
            href={
              "/admin/connect/game-servers?game=" + encodeURIComponent(r.recipe)
            }
          >
            Open VPS tests →
          </Link>
        </div>
      ))}
    </section>
  );
}

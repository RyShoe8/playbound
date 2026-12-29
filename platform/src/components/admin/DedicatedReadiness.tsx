import Link from "next/link";
import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
import { hostingMachines } from "@/lib/dedicatedHosting/coverage";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
export async function DedicatedReadiness({ slug }: { slug: string }) {
  if (process.env.ARENA_STATUS_LEGACY === "1") return null;
  const snapshot = await loadServerInventory().catch(()=>null);
  if (!snapshot || snapshot.stale || snapshot.degraded) {
    return <p role="status" className="text-sm">Server inventory unavailable or stale. Refresh before changing support.</p>;
  }
  const { rows, at, region } = snapshot;
  const options = rows.filter((r) => r.slug === slug);
  if (!options.length) return null;
  const data = await plannerData().catch(()=>null);
  const offers = data?.online ? new Map(hostingMachines(data).map(o=>[o.key,o])) : null;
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
      {offers ? <p className="text-sm">Priced plans and compatible installers are shown separately from live capacity.
        {data?.software?.forge === false && " Forge checkout is closed."}
        {data?.software?.orbit === false && " Orbit checkout is closed."}</p>
        : <p role="status">Plan availability is temporarily unavailable.</p>}
      {options.map((r) => {
        const offer = offers?.get(r.key);
        return (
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
            <p>{r.verified ? "Startup verified" : r.ready ? "Startup pending" : r.reason} · {r.samples} resource samples</p>
            {offers && (offer ? <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3">
              <dt>Arena</dt><dd className="capitalize">{offer.arena.join(", ") || "No priced package"}</dd>
              <dt>Forge</dt><dd>Ubuntu · {offer.ubuntu ? "Installer" : offer.ubuntuPrepared ? "Bring server files" : "Unavailable"}
                {" / "}Windows · {offer.windows ? "Installer" : offer.windowsTrial ? "Bring server files" : "Unavailable"}</dd>
              <dt>Orbit</dt><dd>{offer.ubuntu ? "Ubuntu installer" : "No clean Ubuntu setup"}</dd>
            </dl> : <p>Outside the current hosting planner</p>)}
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
      );})}
    </section>
  );
}

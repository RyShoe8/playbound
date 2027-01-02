import { countGames } from "@/lib/catalogCounts";
import Link from "next/link";
import { auditHosting } from "@/lib/dedicatedHosting/coverage";
import { plannerData } from "@/lib/dedicatedHosting/plannerData";
import { hostingPageSlugs } from "@/lib/dedicatedHosting/packageLineup";
import { buildSitemapSection } from "@/lib/sitemapSections";

export async function HostingCoverage({
  reports,
}: {
  reports: Parameters<typeof auditHosting>[0];
}) {
  let audit: ReturnType<typeof auditHosting>;
  try {
    const [data, pages, urls] = await Promise.all([
      plannerData(),
      hostingPageSlugs(),
      buildSitemapSection("pages"),
    ]);
    if (!data.online) throw Error("Offline");
    audit = auditHosting(
      reports,
      data,
      pages,
      urls.map((row) => row.url),
    );
  } catch {
    return <p role="status">Hosting coverage is temporarily unavailable.</p>;
  }
  return (
    <details className="rounded-xl border border-border bg-card px-4 py-3">
      <summary className="cursor-pointer font-semibold">
        Hosting pages and prices · {audit.games} expected public games · {audit.measured} of {audit.profiles}{" "}
        options measured · {audit.issues.length} games to review
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        A separate audit, not part of the integration totals. Checks public routes, sitemap entries, Arena pricing and hardware
        measurements. Guide-only games can stay listed while sales are closed.
      </p>
      <div className="mb-3 flex gap-4 text-sm font-semibold text-primary">
        <Link href="/admin/connect/game-servers">Test servers</Link>
        <Link href="/admin/hosting">Review packages</Link>
      </div>
      <details className="mb-4">
        <summary className="cursor-pointer font-semibold">
          Game support · Arena {audit.products.arena} · Forge {audit.products.forge} · Orbit {audit.products.orbit}
        </summary>
        <p className="my-2 text-sm text-muted-foreground">
          Each game counts once. Arena requires a priced package. Forge includes
          prepared servers. Orbit requires a fresh Ubuntu install. Standard
          installers cover {countGames(audit.machines.filter(g => g.ubuntu))} games on Ubuntu
          and {countGames(audit.machines.filter(g => g.windows))} on Windows.
          A prepared host needs its own files and a successful local check.
          {!audit.enrollment?.forge && " Forge checkout is closed."}
          {!audit.enrollment?.orbit && " Orbit checkout is closed."}
        </p>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-card">
              <tr>
                {["Game or edition", "Arena", "Forge · Ubuntu", "Forge · Windows", "Orbit · Ubuntu"].map(
                  (label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {audit.machines.map((g) => (
                <tr key={g.key}>
                  <th scope="row" className="p-2 font-medium">
                    <Link
                      href={"/admin/games/" + g.slug + "/status"}
                      prefetch={false}
                      className="hover:underline"
                    >
                      {g.name}
                    </Link>
                  </th>
                  <td className="p-2">{g.arena.join(", ") || "No package"}</td>
                  {[g.ubuntu, g.windows].map((available, i) => (
                    <td
                      key={i}
                      className={
                        available
                          ? "p-2 text-primary"
                          : "p-2 text-muted-foreground"
                      }
                    >
                      {available
                        ? "Included"
                        : i === 0 && g.ubuntuPrepared
                          ? "Prepared host"
                          : i === 1 && g.windowsTrial
                            ? "Local setup"
                            : "Unavailable"}
                    </td>
                  ))}
                  <td className="p-2">{g.ubuntu ? "Included" : "Unavailable"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <ul className="max-h-96 divide-y divide-border overflow-auto">
        {audit.issues.map(({ slug, reasons }) => (
          <li key={slug} className="py-3">
            <Link
              href={"/admin/games/" + slug + "/status"}
              prefetch={false}
              className="font-semibold hover:underline"
            >
              {slug}
            </Link>
            {reasons.map((r) => (
              <p className="text-sm text-muted-foreground" key={r}>
                {r}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

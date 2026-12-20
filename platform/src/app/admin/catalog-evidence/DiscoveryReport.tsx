import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import { factsEnabled } from "@/lib/publicFacts";

const events = ["game_viewed", "catalog_detail_viewed", "catalog_detail_selected",
  "install_clicked", "edition_install_clicked", "game_installed", "game_started", "game_ended"];
type Row = { _id: { game: string; event: string; section: string; surface: string }; count: number };

export async function DiscoveryReport() {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 28);
  let rows: Row[];
  try {
    await dbConnect();
    rows = await TelemetryEvent.aggregate<Row>([
      { $match: { createdAt: { $gte: since }, isBot: false, event: { $in: events },
        "properties.gameSlug": /^[a-z0-9][a-z0-9_-]{0,149}$/ } },
      { $group: { _id: { game: "$properties.gameSlug", event: "$event",
        section: { $cond: [{ $in: ["$event", events.slice(1,3)] }, "$properties.section", ""] },
        surface: { $cond: [{ $in: ["$event", events.slice(1,3)] }, "$properties.surface", ""] } }, count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 500 },
    ]).option({ maxTimeMS: 5000 });
  } catch {
    return <p>Event report unavailable. Check telemetry access.</p>;
  }
  const label = (value: unknown) => typeof value === "string" && /^[a-z0-9_-]{1,150}$/.test(value) ? value : "—";
  return <section className="space-y-3">
    <h2 className="text-xl font-bold">Discovery and play · Last 28 days</h2>
    <p className="text-sm text-muted-foreground">Top 500 event groups since {since.toISOString().slice(0,10)} UTC. Includes events with a game slug and a non-bot flag. Counts can include repeat visits. Current rollout settings can differ from earlier assignments. These events cannot establish a successful install journey or an AI citation.</p>
    {!rows.length ? <p>No matching events.</p> : <div className="max-h-96 overflow-auto">
      <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-card"><tr>
        {["Game", "Family eligible", "Event", "Surface", "Section", "Events"].map(title => <th key={title} className="p-2">{title}</th>)}
      </tr></thead><tbody>{rows.map(({ _id: id, count }, i) => <tr key={i} className="border-b border-border">
        <td>{label(id.game)}</td><td>{typeof id.game === "string" && factsEnabled(id.game) ? "On" : "Off"}</td>
        <td>{id.event}</td><td>{label(id.surface)}</td><td>{label(id.section)}</td><td>{count.toLocaleString()}</td>
      </tr>)}</tbody></table>
    </div>}
  </section>;
}

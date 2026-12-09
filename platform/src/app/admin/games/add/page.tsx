import type { Metadata } from "next";
import { connection } from "next/server";
import { listRuns } from "@/lib/integrations/runs.server";
import { AddGamesForm, IntegrationRunList } from "@/components/admin/integrations/IntegrationRuns";

export const metadata: Metadata = { title: "Admin · Add games" };

export default async function AdminAddGamesPage() {
  await connection();
  const runs = await listRuns({ limit: 100 });
  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Add games</h1>
        <p className="mt-1 max-w-3xl text-muted-foreground">
          Each link becomes a draft and a Game integrator run in Nucleas. The run researches the game, wires install,
          saves, controls, multiplayer, party, LAN, couch, servers and player counts, suggests editions and mods, and
          writes the editorial in the PlayBound voice, with a $5 model budget per game. It finishes in Testing and never
          publishes.
        </p>
      </div>
      <AddGamesForm />
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Runs</h2>
        <IntegrationRunList runs={runs} />
      </section>
    </div>
  );
}

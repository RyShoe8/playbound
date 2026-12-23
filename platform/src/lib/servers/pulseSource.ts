import { listServersForGame } from "./registry";
import { pulseDirectory } from "./pulseCoverage";

// Related games can share a master (OpenHV, OpenE2140) but not hosted
// rooms. Read the existing snapshot, never start another provider query.
export async function pulseSource(slug: string, edition?: string | null) {
  const directory = pulseDirectory(slug, edition);
  if (!directory || directory === slug) return listServersForGame(slug);
  const [local, master] = await Promise.all([
    listServersForGame(slug), listServersForGame(directory, []),
  ]);
  const rooms = local.servers.filter(s => s.sourceType === "playbound_hosted");
  return {
    ...master, supported: master.supported || rooms.length > 0,
    servers: [...rooms, ...master.servers.filter(s => s.sourceType !== "playbound_hosted")],
  };
}

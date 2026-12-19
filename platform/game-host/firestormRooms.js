// Shared between directory requests, never used as an address for game traffic.
let current;
export function firestormRooms() {
  if (current && current.until > Date.now()) return current.result;
  const result = readDirectory();
  current = { result, until: Date.now() + 60_000 };
  result.catch(() => {
    if (current?.result === result) current.until = Date.now() + 10_000;
  });
  return result;
}

async function readDirectory() {
  const response = await fetch("https://totemarts.games/api/servers/firestorm", {
    redirect: "error", signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error("Firestorm directory unavailable");
  const body = await response.json();
  if (!Array.isArray(body?.servers) || body.servers.length > 2000) throw Error("Invalid Firestorm directory");
  return { servers: body.servers };
}

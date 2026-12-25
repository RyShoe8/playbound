import gameplayClients from "./data/gameplayClients.json";
import handoffs from "./data/gameplayHandoffs.json";

// A store, patcher or anti-cheat can outlive the Windows game. Only use
// process-name probes for distinctive images. Shared names like Generals.exe
// must still match the executable of the tracked launch itself.
export function hasGameplayHandoff(slug: string): boolean {
  return Object.hasOwn(handoffs, slug);
}

export function windowsGameplayClients(slug: string): string[] | undefined {
  if (hasGameplayHandoff(slug)) return [handoffs[slug as keyof typeof handoffs]];
  return Object.hasOwn(gameplayClients, slug) ? [...gameplayClients[slug as keyof typeof gameplayClients]] : undefined;
}

import gameplayClients from "./data/gameplayClients.json";

export function windowsGameplayClients(slug: string): string[] | undefined {
  return Object.hasOwn(gameplayClients, slug) ? [...gameplayClients[slug as keyof typeof gameplayClients]] : undefined;
}

// Only assigned on creation. Existing worlds keep their recorded runtime.
export const privateRuntimes = {
  "core-keeper:base": "core-keeper",
  "team-fortress-2:open-fortress": "open-fortress",
  "factorio:base": "factorio",
  "terraria:base": "terraria",
  "xonotic:base": "xonotic",
  "team-fortress-2:base": "team-fortress-2",
  "counter-strike-2:base": "counter-strike-2",
  "barotrauma:base": "barotrauma",
  "necesse:base": "necesse",
  "space-station-14:base": "space-station-14",
  "rimworld:rimworld-together": "rimworld-together",
} as const;

export type PrivateGame = (typeof privateRuntimes)[keyof typeof privateRuntimes];
export function privateRuntimeFor(key: string): PrivateGame | undefined {
  return Object.hasOwn(privateRuntimes, key) ? privateRuntimes[key as keyof typeof privateRuntimes] : undefined;
}

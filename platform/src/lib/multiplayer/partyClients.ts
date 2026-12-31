import type { EditionInstallConfig } from "../editionTypes";

// Standalone Steam clients can share a catalog parent without sharing an
// install or a lobby. A title or a Multiplayer tag cannot identify the app.
const steamLobbyClients = new Map([
  ["scp-containment-breach", new Map([["multiplayer", "1782380"], ["labrat", "1402020"]])],
]);

export function hasSteamPartyClients(game?: string | null) {
  return !!game && steamLobbyClients.has(game);
}

export function matchesPartyClient(game: string, ed: {
  slug?: string; gameSlug?: string; status?: string; visibility?: string;
  installMethod?: string; installConfig?: EditionInstallConfig;
}) {
  const clients = steamLobbyClients.get(game);
  if (!clients) return true;
  const expected = ed.slug && clients.get(ed.slug);
  return Boolean(expected && ed.gameSlug === game && ed.status === "active" && ed.visibility === "public" &&
    ed.installMethod === "steam" && String(ed.installConfig?.steam?.appId) === expected);
}

// These parties meet in a lobby supplied only by the named desktop edition.
// The base game's store URL is never enough to enable the party.
export const editionLobbyClients: Readonly<Record<string, string>> = {
  "kerbal-space-program": "luna-multiplayer",
  "star-wars-knights-of-the-old-republic": "kjk-co-op",
  "star-wars-knights-of-the-old-republic-ii-the-sith-lords": "kjk-co-op",
  "wing-commander-35th-anniversary-edition": "wing-commander-rtx",
};

// The store supplies the original game. These parties launch a networked
// edition instead, so eligibility and client selection must agree.
export const editionPartyClients: Readonly<Record<string, string>> = {
  ...editionLobbyClients,
  "gangsters-organized-crime": "opengangsters",
  "populous-the-beginning": "populous-reincarnated",
  "star-wars-dark-forces-remaster": "co-op-edition",
};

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

// The store supplies the original game. These parties launch a networked
// edition instead, so eligibility and client selection must agree.
export const editionPartyClients: Readonly<Record<string, string>> = {
  "gangsters-organized-crime": "opengangsters",
  "populous-the-beginning": "populous-reincarnated",
  "star-wars-dark-forces-remaster": "co-op-edition",
};

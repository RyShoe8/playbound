// A general invite has no requested title. An invitation from a match must
// keep the intended title (including imports) and edition throughout.
export function assertPartyChoice(party, game, edition, imported) {
  if (!game && !imported) return;
  const build = (key) => (!key || ["official", "default", "__base__"].includes(key) ? "official" : key);
  if (
    (party.gameSlug || "") !== (game || "") ||
    (party.importedSlug || "") !== (imported || "") ||
    build(party.editionSlug) !== build(edition)
  ) {
    throw Error("Your party has a different game or edition. Open the party to review it before inviting.");
  }
}
export function planKey(at, game, edition, imported) {
  return game || imported ? JSON.stringify([at, game, edition, imported]) : String(at);
}

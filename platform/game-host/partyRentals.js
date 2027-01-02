/**
 * Party games that customers can also rent. A party room runs from the shared
 * games folder. A rented room runs from a root-owned copy as its own Unix user,
 * through tools/customer-managed-rooms.py. Ports and seats stay those of the
 * party game, so both kinds draw from one pool.
 */
import { PARTY_GAMES } from "./partyGames.js";

// The program inside tools/stage-party-rentals.py's published copy. Source
// games also carry their folder, and only these get a console password.
const rentals = {
  "pirates-vikings-and-knights-ii": { engine: "srcds_linux32", game: "pvkii", maps: ["bt_island"] },
  "pre-fortress-2": { engine: "srcds_linux", game: "pf2", maps: ["ctf_2fort"] },
  dystopia: { engine: "bin/linux32/srcds", game: "dystopia", maps: ["dys_broadcast"] },
  soldat: { engine: "soldatserver", console: true },
  cs2d: { engine: "cs2d_dedicated" },
  "cube-2-sauerbraten": { engine: "usr/lib/cube2/cube2_server" },
  srb2: { engine: "lsdlsrb2" },
  "dr-robotniks-ring-racers": { engine: "ringracers" },
  "nazi-zombies-portable": { engine: "nzportable64" },
};

export const PARTY_RENTALS = Object.freeze(Object.fromEntries(Object.entries(rentals).map(([slug, rental]) => {
  const { first, last, stride = 1, cap } = PARTY_GAMES[slug];
  return [slug, Object.freeze({
    port: first, end: last - stride + 1, stride, cap, maps: ["default"], party: true, ...rental,
    binary: "/usr/local/libexec/playbound-isolated-" + slug + "-data-v1/" + rental.engine,
  })];
})));
export const isPartyRental = slug => Object.hasOwn(PARTY_RENTALS, slug);

const rented = ctx => Boolean(ctx?.customerOwned || ctx?.identityProfile);

/** One recipe per slug: rented rooms take the isolated launch, every other room the party one. */
export function withRentals(party, rental) {
  return {
    ...party,
    // The first start of a rented copy checks every file before the engine runs.
    identityStartupReadyTimeoutMs: 300_000,
    resolveBinary: (files, ctx) => rented(ctx) ? null : party.resolveBinary(files, ctx),
    prepareSpawn: async (port, ctx) => rented(ctx) ? undefined : party.prepareSpawn(port, ctx),
    cwd: (port, ctx) => rented(ctx) ? rental.cwd(port, ctx) : party.cwd(port, ctx),
    args: (port, ctx) => rented(ctx) ? rental.args(port, ctx) : party.args(port, ctx),
    spawnEnv: (port, ctx) => rented(ctx) ? {} : party.spawnEnv(port, ctx),
  };
}

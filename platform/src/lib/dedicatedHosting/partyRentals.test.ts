import { expect, it, vi } from "vitest";
import { PARTY_RENTALS } from "../../../game-host/partyRentals.js";
import { PARTY_ONLY_GAMES } from "../gameHost/partyOnlyGames";
import { isPendingDedicatedProfile, rentalProfileAllowed } from "./pendingGames";
import { privateRuntimeFor } from "./privateRuntimes";
import { rentalBarredReason } from "./rentalsBarred";
import { launchRoom } from "./servers";
import { withEnrolledRooms, type HostingTier } from "./tier";

const mocks = vi.hoisted(() => ({ request: vi.fn(), recipe: "", pending: null as string | null }));
vi.mock("@/lib/gameHost/client", () => ({ requestManagedHostRoom: mocks.request }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { findOne: () => ({ select: () => ({ lean: async () => ({}) }) }) } }));
vi.mock("@/lib/models/CommunityServerProfile", () => ({ default: { findOne: () => ({ select: () => ({ lean: async () => ({ recipeSlug: mocks.recipe }) }) }) } }));
vi.mock("./runtimeAllocation", () => ({ customerRuntimeAllocation: async () => ({ cpuMillis: 1000, memoryMiB: 1024 }) }));
vi.mock("@/lib/integrations/overlay", async load => ({ ...await load<object>(),
  catalogIntegrations: () => mocks.pending ? { dedicatedServerPending: mocks.pending } : null }));

const slugs = Object.keys(PARTY_RENTALS);

// Nobody has checked these games' terms on paid hosting, so they have no rental recipe.
const licenceUnchecked = ["puck", "operation-harsh-doorstop", "mount-and-blade-warband"];

it("sorts every party game into rentable, barred or unchecked", () => {
  for (const slug of Object.keys(PARTY_ONLY_GAMES))
    expect([slugs.includes(slug), Boolean(rentalBarredReason(slug)), licenceUnchecked.includes(slug)].filter(Boolean), slug).toHaveLength(1);
});

it("never rents a barred game, even without a catalog note", () => {
  for (const slug of ["knockout-city", "unreal-tournament-2004", "urban-terror", "sven-co-op", "zombie-panic-source", "mechwarrior-living-legends"])
    expect(rentalProfileAllowed(slug + ":base"), slug).toBe(false);
});

it.each(slugs)("rents %s only with its own identity, and only once its note is gone", async slug => {
  const key = slug + ":base", cap = PARTY_ONLY_GAMES[slug].cap;
  const server = { _id: "0123456789abcdef01234567", gameSlug: slug, profileKey: key, name: "Friday",
    privateRuntime: privateRuntimeFor(key), allocatedSlots: Math.min(4, cap), settings: {} };
  mocks.recipe = slug;
  mocks.request.mockClear();
  mocks.pending = "Test it on the server first.";
  expect(isPendingDedicatedProfile(key)).toBe(true);
  expect((await launchRoom(server)).status).toBe("failed");
  mocks.pending = null;
  expect(isPendingDedicatedProfile(key)).toBe(false);
  expect((await launchRoom({ ...server, allocatedSlots: cap + 1 })).status).toBe("failed");
  expect(mocks.request).not.toHaveBeenCalled();
  await launchRoom(server);
  expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({
    gameSlug: slug, customerOwned: true, identityProfile: slug + "-unix-v1", settings: { maxPlayers: server.allocatedSlots } }));
  const basic = withEnrolledRooms({ key: "basic", resourceClass: { key: "rooms_basic" }, games: [] } as unknown as HostingTier);
  expect(basic.games.some(game => game.profileKey === key)).toBe(true);
});

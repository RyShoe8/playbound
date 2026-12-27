import {afterEach,expect,it,vi} from "vitest";
import {frontierEnabled} from "./frontierEnabled";
import {withEnrolledRooms,type HostingTier} from "./tier";
import {rentalPlayerLimit} from "@/lib/gameHost/playerLimits";

afterEach(()=>vi.unstubAllEnvs());
it("requires explicit enrollment, HTTPS and Extreme, even with a saved profile",()=>{
  const profileKey="monster-hunter-frontier:base";
  const tier={key:"extreme",resourceClass:{key:"rooms_extreme",cpuPerUnit:2,memoryMbPerUnit:8192},games:[{profileKey,enabled:true}]} as unknown as HostingTier;
  const offers=(t:HostingTier)=>withEnrolledRooms(t).games.some(g=>g.profileKey===profileKey);
  vi.stubEnv("PLAYBOUND_FRONTIER_RENTALS","0");
  vi.stubEnv("GAME_HOST_URL","https://example.com");
  expect(offers(tier)).toBe(false);
  vi.stubEnv("PLAYBOUND_FRONTIER_RENTALS","1");
  vi.stubEnv("GAME_HOST_URL","http://example.com");
  expect(frontierEnabled()).toBe(false);
  expect(offers(tier)).toBe(false);
  vi.stubEnv("GAME_HOST_URL","https://example.com");
  expect(offers(tier)).toBe(true);
  expect(offers({...tier,key:"pro"})).toBe(false);
  expect(offers({...tier,games:[]})).toBe(false);
  expect(rentalPlayerLimit(profileKey,32)).toBe(8);
});

import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {GET,POST} from "./route";

const mocks=vi.hoisted(()=>({
  jar:{get:vi.fn(),set:vi.fn(),delete:vi.fn()},
  links:{createIndex:vi.fn(),updateOne:vi.fn(),deleteOne:vi.fn()},
  user:vi.fn(),provider:vi.fn(),
}));
vi.mock("next/headers",()=>({cookies:async()=>mocks.jar}));
vi.mock("@/lib/friendsAuth",()=>({getFriendsUserId:mocks.user}));
vi.mock("@/lib/events/valorant.server",async original=>({
  ...await original<typeof import("@/lib/events/valorant.server")>(),riotLinks:async()=>mocks.links,
}));
const site="https://playbound.club",uri=site+"/api/auth/riot";
const submit=(fields:Record<string,string>,origin=site)=>POST(new Request(uri,{
  method:"POST",headers:{origin},body:new URLSearchParams(fields)
}));
const callback=(params:string)=>GET(new Request(uri+"?"+params));

beforeEach(()=>{
  vi.stubGlobal("fetch",mocks.provider);
  vi.stubEnv("PLAYBOUND_CAMPAIGN_ROOMS","1");
  vi.stubEnv("RIOT_CLIENT_ID","fixture");
  vi.stubEnv("RIOT_CLIENT_SECRET","fixture");
  vi.stubEnv("RIOT_REDIRECT_URI",uri);
  vi.stubEnv("RIOT_VAL_API_KEY","fixture");
  mocks.user.mockResolvedValue("member");
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetAllMocks();});

it("requires explicit consent and binds the callback to the signed-in member",async()=>{
  expect((await submit({})).status).toBe(403);
  expect((await submit({consent:"yes"},"https://elsewhere.example")).status).toBe(403);
  expect(mocks.jar.set).not.toHaveBeenCalled();
  const auth=new URL((await submit({consent:"yes"})).headers.get("location")!);
  expect(auth.origin+auth.pathname).toBe("https://auth.riotgames.com/authorize");
  expect(auth.searchParams.get("redirect_uri")).toBe(uri);
  const state=auth.searchParams.get("state");
  expect(state).toMatch(/^[a-f0-9]{48}$/);
  expect(mocks.jar.set).toHaveBeenCalledWith("__Host-pb-riot",state+".member",expect.objectContaining({httpOnly:true,secure:true,sameSite:"lax"}));
  mocks.jar.get.mockReturnValue({value:state+".other"});
  expect((await callback("code=test&state="+state)).headers.get("location")).toContain("status=retry");
  mocks.jar.get.mockReturnValue({value:state+".member"});
  expect((await callback("error=access_denied&state="+state)).headers.get("location")).toContain("status=cancelled");
  expect(mocks.provider).not.toHaveBeenCalled();
  expect(mocks.links.updateOne).not.toHaveBeenCalled();
});

it("stores only the consenting member's player ID and link date and permits unlinking after key removal",async()=>{
  mocks.jar.get.mockReturnValue({value:"state.member"});
  mocks.provider.mockResolvedValueOnce(Response.json({access_token:"temporary",refresh_token:"unused"}))
    .mockResolvedValueOnce(Response.json({puuid:"fixture-player-id",gameName:"unused"}));
  expect((await callback("state=state&code=test")).headers.get("location")).toContain("status=linked");
  expect(mocks.provider.mock.calls.map(c=>c[0])).toEqual(["https://auth.riotgames.com/token","https://americas.api.riotgames.com/riot/account/v1/accounts/me"]);
  expect(mocks.links.createIndex).toHaveBeenCalledWith({puuid:1},{unique:true});
  expect(mocks.links.updateOne).toHaveBeenCalledWith({_id:"member"},{$set:{puuid:"fixture-player-id",linkedAt:expect.any(Date)}},{upsert:true});
  vi.stubEnv("RIOT_REDIRECT_URI","");
  expect((await submit({action:"unlink"})).headers.get("location")).toBe(site+"/events/riot?status=unlinked");
  expect(mocks.links.deleteOne).toHaveBeenCalledWith({_id:"member"});
});

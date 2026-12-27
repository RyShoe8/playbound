import {it,expect,vi,beforeEach} from "vitest";
import {POST} from "./route";
const m=vi.hoisted(()=>({get:vi.fn(),login:vi.fn(),active:vi.fn(),same:vi.fn(),update:vi.fn(),auth:vi.fn()}));
vi.mock("@/lib/dedicatedHosting/pendingGames",()=>({isPendingDedicatedProfile:()=>false}));
vi.mock("@/lib/db",()=>({default:async()=>{}}));
vi.mock("@/lib/friendsAuth",()=>({getFriendsUserId:m.auth}));
vi.mock("@/lib/models/CommunityServer",()=>({default:{findOne:()=>({select:m.get}),exists:m.same,updateOne:m.update}}));
vi.mock("@/lib/models/DedicatedSubscription",()=>({default:{exists:m.active}}));
vi.mock("@/lib/models/User",()=>({default:{}}));
vi.mock("@/lib/gameHost/client",()=>({getHunterLogin:m.login}));
const id="a".repeat(24),member="b".repeat(24),owner="c".repeat(24);
const room={ownerId:owner,frontierHunters:[member],dedicatedSubscriptionId:id,runtimeState:"running",desiredState:"running",host:"192.0.2.1",port:28611,runtimeId:"first"};
const call=(action="login")=>POST(new Request("https://example.com",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,member:owner})}),{params:Promise.resolve({id})});
beforeEach(()=>{
  vi.clearAllMocks();m.auth.mockResolvedValue(member);m.get.mockResolvedValue(room);
  m.active.mockResolvedValue(true);m.same.mockResolvedValue(true);m.login.mockResolvedValue({username:"hunter",password:"secret"});
});
it("uses only the signed-in hunter even if the payload requests the owner",async()=>{
  const res=await call();
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(await res.json()).toMatchObject({channel:28613,password:"secret"});
  expect(m.login).toHaveBeenCalledWith(id,member,"first");
});
it("denies strangers, inactive subscriptions and roster changes by guests",async()=>{
  expect((await call("remove")).status).toBe(404);
  m.auth.mockResolvedValueOnce(id);
  expect((await call()).status).toBe(404);
  m.active.mockResolvedValue(false);
  expect((await call()).status).toBe(404);
  expect(m.update).not.toHaveBeenCalled();expect(m.login).not.toHaveBeenCalled();
});
it("discards credentials if the room changed during the request",async()=>{
  m.same.mockResolvedValue(false);
  expect(await (await call()).text()).not.toContain("secret");
});
it("permits owner removal only with a stopped-room write guard",async()=>{
  m.auth.mockResolvedValue(owner);
  const req=new Request("https://example.com",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"remove",member})});
  m.update.mockResolvedValue({matchedCount:0});
  expect((await POST(req,{params:Promise.resolve({id})})).status).toBe(409);
  expect(m.update).toHaveBeenCalledWith(expect.objectContaining({runtimeState:"stopped",desiredState:"stopped",ownerId:owner}),{$pull:{frontierHunters:member}});
});

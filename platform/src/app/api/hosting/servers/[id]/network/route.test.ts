import {it,vi,expect,beforeEach} from "vitest";
import {GET,POST} from "./route";
const m=vi.hoisted(()=>({auth:vi.fn(),user:vi.fn(),network:vi.fn(),read:vi.fn(),write:vi.fn(),save:vi.fn()}));
vi.mock("@/lib/friendsAuth",()=>({getFriendsUserId:m.user}));
vi.mock("@/lib/dedicatedHosting/access",()=>({authorizeServer:m.auth}));
vi.mock("@/lib/gameHost/client",()=>({hostNetwork:m.network}));
vi.mock("@/lib/models/NetworkIncident",()=>({NetworkPreference:{findById:m.read,updateOne:m.write}}));
vi.mock("@/lib/telemetry/server/saveEvent",()=>({saveEvent:m.save}));
const id="0123456789abcdef01234567";
const ctx={params:Promise.resolve({id})};
const url="https://example.org/api/hosting/servers/"+id+"/network";
const post=(body:object,site="same-origin")=>POST(new Request(url,{method:"POST",headers:{"content-type":"application/json","sec-fetch-site":site},body:JSON.stringify(body)}),ctx);
beforeEach(()=>{
  vi.clearAllMocks();
  m.user.mockResolvedValue("me");
  m.auth.mockResolvedValue({role:"owner",server:{gameSlug:"cs2"}});
  m.write.mockResolvedValue({modifiedCount:1});
});
it("rejects signed out users and hides unrelated rooms before querying the host",async()=>{
  m.user.mockResolvedValueOnce(null);
  expect((await GET(new Request(url),ctx)).status).toBe(401);
  m.auth.mockResolvedValueOnce({error:"Not found",status:404});
  expect((await GET(new Request(url),ctx)).status).toBe(404);
  expect(m.network).not.toHaveBeenCalled();
});
it("limits changes to the owner and rejects cross-site actions",async()=>{
  m.auth.mockResolvedValueOnce({role:"moderator",server:{}});
  expect((await post({notify:true})).status).toBe(400);
  expect((await post({notify:true},"cross-site")).status).toBe(403);
  expect((await post({action:"block"})).status).toBe(400);
  expect(m.write).not.toHaveBeenCalled();
  expect((await post({notify:true})).status).toBe(200);
  expect(m.write).toHaveBeenCalledWith({_id:"me/"+id},{$set:{userId:"me",serverId:id,notify:true}},{upsert:true});
});
it("reports a room once and permits retry after telemetry fails",async()=>{
  m.network.mockResolvedValue(null);
  m.save.mockRejectedValueOnce(Error("offline"));
  expect((await post({report:true})).status).toBe(503);
  expect(m.write.mock.calls[1][1]).toEqual({$unset:{lastReport:1}});
  m.write.mockRejectedValueOnce({code:11000});
  expect((await post({report:true})).status).toBe(200);
  expect(m.save).toHaveBeenCalledTimes(1);
});

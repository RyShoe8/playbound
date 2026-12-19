import {afterEach,expect,it,vi} from "vitest";
import {HEAD,POST} from "./route";
const callbacks=vi.hoisted(()=>({reportFaults:vi.fn(),deliverTransitions:vi.fn()}));
vi.mock("@/lib/gameHost/networkIncidents",()=>callbacks);
vi.mock("@/lib/gameHost/trafficAlerts",()=>callbacks);
const send=(data:unknown,token="test")=>{
  vi.stubEnv("GAME_HOST_SECRET","test");
  const body=JSON.stringify(data);
  return POST(new Request("https://example.org/api/cron/network-incidents",{method:"POST",body,
    headers:{authorization:"Bearer "+token,"content-length":String(Buffer.byteLength(body))}}));
};
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
it("advertises availability without disclosing monitor data",()=>{
  const res=HEAD();
  expect(res.status).toBe(204);
  expect(res.headers.get("X-PlayBound-Receiver")).toBe("network-v1");
  expect(res.body).toBeNull();
});
const fault={at:Math.floor(Date.now()/1000),code:"NETWORK_OFFLINE"};
const transition={at:fault.at,kind:"customer",key:"demo",game:"cs2",level:"elevated",version:1,active:false,reasons:["Packet surge"]};
it("rejects unknown clients, unbounded batches and extra fields",async()=>{
  expect((await send([fault],"wrong")).status).toBe(401);
  expect((await send(Array(33).fill(fault))).status).toBe(400);
  expect((await send([{...transition,address:"private"}])).status).toBe(400);
  expect(callbacks.reportFaults).not.toHaveBeenCalled();
});
it("acknowledges only after both stores succeed",async()=>{
  callbacks.deliverTransitions.mockRejectedValueOnce(new Error("retry"));
  expect((await send([transition])).status).toBe(503);
  expect(await (await send([transition,fault])).json()).toEqual({received:2});
  expect(callbacks.reportFaults).toHaveBeenLastCalledWith([fault]);
  expect(callbacks.deliverTransitions).toHaveBeenLastCalledWith([transition],expect.any(Number));
});

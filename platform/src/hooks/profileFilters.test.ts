import {afterEach,expect,it,vi} from "vitest";
import {persistProfileFilter,readProfileFilters} from "./profileFilters";

afterEach(()=>{vi.unstubAllGlobals();});
it("shares simultaneous profile reads and releases them before the next navigation",async()=>{
  const api=vi.fn(async()=>Response.json({preferences:{discoveryMode:"PAID",compatibilityFilter:"all"}}));
  vi.stubGlobal("fetch",api);
  const first=readProfileFilters("a");
  expect(readProfileFilters("a")).toBe(first);
  expect(readProfileFilters("b")).not.toBe(first);
  expect(await first).toMatchObject({discoveryMode:"PAID"});
  await readProfileFilters("a");
  expect(api).toHaveBeenCalledTimes(3);
});
it("distinguishes an empty profile from an outage and keeps writes alive across navigation",async()=>{
  const api=vi.fn().mockResolvedValueOnce(new Response(null,{status:502})).mockResolvedValueOnce(Response.json({preferences:{}})).mockResolvedValueOnce(new Response());
  vi.stubGlobal("fetch",api);
  expect(await readProfileFilters("me")).toBeNull();
  expect(await readProfileFilters("me")).toEqual({});
  await persistProfileFilter({compatibilityFilter:"all"});
  expect(api).toHaveBeenLastCalledWith("/api/auth/preferences",expect.objectContaining({keepalive:true,method:"PATCH",body:'{"compatibilityFilter":"all"}'}));
});

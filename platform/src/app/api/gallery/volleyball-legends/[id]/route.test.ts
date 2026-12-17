import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const id = "86739252417401";
const call = (key = id) => GET(new Request("https://playbound.club/"), { params: Promise.resolve({ id: key }) });
const url = "https://tr.rbxcdn.com/180DAY-d24c27b4c033e59f0ec11355ce498edb/768/432/Image/Png/noFilter";
afterEach(() => { vi.unstubAllGlobals(); });

it("only resolves approved gallery IDs", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect((await call("1")).status).toBe(404);
  expect(fetcher).not.toHaveBeenCalled();
});
it("matches by ID and refreshes the redirect", async () => {
  vi.stubGlobal("fetch", async () => Response.json({data: [
    { targetId: 1, state: "Completed", imageUrl: "bad" },
    { targetId: Number(id), state: "Completed", imageUrl: url }
  ]}));
  const result = await call();
  expect(result.status).toBe(307);
  expect(result.headers.get("location")).toBe(url);
});
it.each([["Blocked", url],["Completed", url.replace("com/", "com.invalid/")]])("rejects invalid media %s", async (state,imageUrl) => {
  vi.stubGlobal("fetch", async () => Response.json({data:[{targetId:Number(id),state,imageUrl}]}));
  expect((await call()).status).toBe(503);
});

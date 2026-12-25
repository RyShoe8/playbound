import { afterEach, expect, it, vi } from "vitest";
import { createMongoProvider } from "./mongodb";

afterEach(() => vi.unstubAllGlobals());

it("keeps event context for other providers without posting duplicate Mongo identity data", async () => {
  const post = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("window", { location: { pathname: "/games" } });
  vi.stubGlobal("fetch", post);
  const provider = createMongoProvider();
  const context = {
    timestamp: "2026-01-02T03:04:05Z", userId: "untrusted", sessionId: "session-id",
    anonymousId: "browser-install", viewport: "320x568", deviceType: "mobile", webdriver: true,
  };
  await provider.identify("user-123", context);
  await provider.page("/games", context);
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({
    timestamp: context.timestamp, sessionId: context.sessionId, anonymousId: context.anonymousId,
    event: "page_view", properties: { path: "/games", deviceType: "mobile", webdriver: true },
  });
  expect(context.userId).toBe("untrusted");
  expect(context.viewport).toBe("320x568");
});

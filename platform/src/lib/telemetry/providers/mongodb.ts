import type { TelemetryIngestPayload, TelemetryProvider } from "../types";
import { isTelemetryExcludedPath } from "../types";

function stripInternal(properties?: Record<string, unknown>): {
  payloadProps: Record<string, unknown>;
  sessionId: string;
  anonymousId: string;
  timestamp: string;
} {
  const p = { ...(properties || {}) };
  const sessionId = String(p.sessionId || "");
  const anonymousId = String(p.anonymousId || "");
  const timestamp =
    typeof p.timestamp === "string" ? p.timestamp : new Date().toISOString();

  // Ingest resolves the account from authentication. Avoid a second copy of
  // envelope fields and browser display metadata that no Mongo report reads.
  for (const key of ["sessionId", "anonymousId", "userId", "timestamp", "screen", "viewport", "timezone", "language"]) {
    delete p[key];
  }
  return { payloadProps: p, sessionId, anonymousId, timestamp };
}

async function postEvent(
  event: string,
  properties?: Record<string, unknown>
): Promise<void> {
  if (typeof window === "undefined") return;
  if (isTelemetryExcludedPath(window.location.pathname)) return;

  const { payloadProps, sessionId, anonymousId, timestamp } =
    stripInternal(properties);

  if (!sessionId || !anonymousId) return;

  const body: TelemetryIngestPayload = {
    event,
    properties: payloadProps,
    timestamp,
    sessionId,
    anonymousId,
  };

  try {
    const res = await fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
    if (!res.ok && process.env.NODE_ENV === "development") {
      console.warn("[telemetry/mongo] ingest failed", res.status);
    }
  } catch {
    // Fail-soft: network errors must never surface to UX.
  }
}

/**
 * Mongo provider — POSTs to /api/telemetry. Never writes Mongoose from client.
 */
export function createMongoProvider(): TelemetryProvider {
  return {
    name: "mongodb",

    track(event, properties) {
      return postEvent(event, properties);
    },

    page(name, properties) {
      return postEvent("page_view", { ...properties, path: name || properties?.path });
    },

    // Authenticated events already carry the server-resolved user ID.
    identify() {},

    error(name, properties) {
      return postEvent("error", { ...properties, errorName: name });
    },

    timing(metric, ms, properties) {
      return postEvent("timing", {
        ...properties,
        metric,
        milliseconds: ms,
      });
    },
  };
}

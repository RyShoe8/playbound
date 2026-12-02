import { expect, it } from "vitest";
import { redundantTelemetryIndexes } from "./redundantIndexes";

it("selects only the exact three covered single-field indexes", () => {
  expect(redundantTelemetryIndexes([
    { name: "event_1", key: { event: 1 } },
    { name: "events_by_date", key: { event: 1, createdAt: -1 } },
    { name: "sessionId_1", key: { sessionId: 1 } },
    { name: "sessions_by_date", key: { sessionId: 1, createdAt: -1 } },
    { name: "_id_", key: { _id: 1 } },
  ])).toEqual(["event_1"]);
});

it.each([
  { unique: true }, { sparse: true }, { hidden: true },
  { partialFilterExpression: { event: "page_view" } }, { expireAfterSeconds: 60 },
])("preserves special indexes and refuses special covering indexes: %j", extra => {
  const source = { name: "event_1", key: { event: 1 } };
  const cover = { name: "event_created", key: { event: 1, createdAt: -1 } };
  expect(redundantTelemetryIndexes([{ ...source, ...extra }, cover])).toEqual([]);
  expect(redundantTelemetryIndexes([source, { ...cover, ...extra }])).toEqual([]);
});

it("rejects a different field order or collation", () => {
  const source = { name: "userId_1", key: { userId: 1 } };
  expect(redundantTelemetryIndexes([source, { name: "wrong", key: { createdAt: -1, userId: 1 } }])).toEqual([]);
  expect(redundantTelemetryIndexes([source, { name: "wrong", key: { userId: 1, createdAt: -1 }, collation: { locale: "en" } }])).toEqual([]);
});

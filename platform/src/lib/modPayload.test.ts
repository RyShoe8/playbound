import { expect, it } from "vitest";
import { modPayloadSchema } from "./modPayload";

it("preserves a saved archive hash when older editors omit the field", () => {
  const schema = modPayloadSchema.pick({ archiveSha256: true });
  expect(schema.parse({}).archiveSha256).toBeUndefined();
  expect(schema.parse({ archiveSha256: "" }).archiveSha256).toBeNull();
  expect(schema.parse({ archiveSha256: "AB".repeat(32) }).archiveSha256).toBe("ab".repeat(32));
  expect(() => schema.parse({ archiveSha256: "abc" })).toThrow();
});

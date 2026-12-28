import { it, expect } from "vitest";
import { cropQuality } from "./ArtworkPreview";
it("measures the usable crop instead of just the longest edge", () => {
  expect(cropQuality(1200, 1800).lines).toBe(675);
  expect(cropQuality(2560, 650).quality).toBe("Below 720p");
  expect(cropQuality(1920, 1080).quality).toBe("Full HD");
  expect(cropQuality(2560, 1440).lines).toBe(1440);
});

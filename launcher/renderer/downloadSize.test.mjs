import test from "node:test";
import assert from "node:assert/strict";
import { downloadSize } from "./downloadSize.mjs";

test("edition sizes handle decimal MB, older size labels and missing values", () => {
  for (const [value, expected] of [
    [125000, "125 GB"], ["~125000 MB", "125 GB"], [1000, "1 GB"],
    [12500, "12.5 GB"], [999, "999 MB"], ["~2 GB", "2 GB"], [null, ""], [0, ""],
  ]) assert.equal(downloadSize(value), expected);
});

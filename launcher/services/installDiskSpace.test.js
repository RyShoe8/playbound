const test = require("node:test");
const assert = require("node:assert/strict");
const { isDiskSpaceError, diskSpaceMessage } = require("./installDiskSpace");
const { estimateInstallSpace } = require("./installDiskSpace");

test("catalog installed-size labels are not inflated as compressed archives", () => {
  const gb = 1024 ** 3;
  const estimate = estimateInstallSpace({ approxSize: "~36864 MB" });
  assert.equal(estimate.estimatedExtractBytes, 36 * gb);
  assert.equal(estimate.estimatedDownloadBytes + estimate.estimatedExtractBytes, 72 * gb);
  assert.deepEqual(estimateInstallSpace({approxSize: "~36 GB"}, 10 * gb), {
    estimatedDownloadBytes: 10 * gb, estimatedExtractBytes: 36 * gb,
  });
  assert.deepEqual(estimateInstallSpace({sizeMB: 36864, approxSize: "~1 GB"}, 10 * gb), {
    estimatedDownloadBytes: 10 * gb, estimatedExtractBytes: 36 * gb,
  });
  assert.equal(estimateInstallSpace({}, 4 * gb).estimatedExtractBytes, 10 * gb);
  assert.equal(estimateInstallSpace({sizeBytes: Infinity}).estimatedDownloadBytes, gb);
});

test("recognizes filesystem, extraction and preflight disk-space failures", () => {
  for (const error of [
    { code: "ENOSPC", message: "write failed" },
    { code: "DISK_FULL", message: diskSpaceMessage({ code: "ENOSPC" }) },
    { message: "Extraction failed", stderrTail: "There is not enough space on the disk." },
    { message: "Download failed", cause: { code: "ENOSPC" } },
    { message: "Not enough free disk space on target drive D:" },
  ]) assert.equal(isDiskSpaceError(error), true);
  assert.equal(isDiskSpaceError({ message: "HTTP 503 download failed" }), false);
  assert.equal(isDiskSpaceError({ message: "EACCES permission denied" }), false);
});

test("keeps preflight measurements and explains unexpected filesystem failures", () => {
  const message = "Game requires 10 GB but only 2 GB is available.";
  assert.equal(diskSpaceMessage({ message }), message);
  assert.match(diskSpaceMessage({ code: "ENOSPC" }), /another drive/);
});

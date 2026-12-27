function isDiskSpaceError(error) {
  const details = [error?.code, error?.message, error?.stderr, error?.stderrTail,
    error?.cause?.code, error?.cause?.message].filter(Boolean).join(" ");
  return /\bDISK_FULL\b|\bENOSPC\b|\bERROR_DISK_FULL\b|\bERROR_HANDLE_DISK_FULL\b|no space left on device|disk (?:is )?full|not enough (?:free )?(?:disk )?space|insufficient (?:free )?(?:disk )?space/i.test(details);
}

function diskSpaceMessage(error) {
  const message = String(error?.message || "");
  if (/requires.*GB.*available/i.test(message)) return message;
  return "The drive used for installation ran out of space. Free some space or choose a default install folder on another drive, then try installing again. Downloads and extraction also need temporary space.";
}

function estimateInstallSpace(entry, archiveBytes) {
  const positive = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;
  const gb = 1024 ** 3;
  const label = String(entry.approxSize || "").match(/([\d.]+)\s*(GB|MB)/i);
  // approxSize is generated from catalog sizeMB: it describes the game, not
  // a measured compressed archive. Do not multiply it by an extraction ratio.
  const installed = positive(entry.sizeMB) * 1024 ** 2 ||
    (label ? positive(label[1]) * (label[2].toUpperCase() === "GB" ? gb : 1024 ** 2) : 0);
  const downloaded = positive(archiveBytes) || positive(entry.sizeBytes);
  return {
    estimatedDownloadBytes: downloaded || installed || gb,
    estimatedExtractBytes: installed || Math.max((downloaded || gb) * 2.5, 2 * gb),
  };
}

module.exports = { isDiskSpaceError, diskSpaceMessage, estimateInstallSpace };

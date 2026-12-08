/** Retired: game, mod and edition packages belong in the private S3 archive. */
console.error(
  "mirror:asset is retired: do not host game, mod or edition packages on Vercel Blob. " +
  "Use Admin Download Mirrors to archive the verified upstream package to private S3. " +
  "Existing mirror.playbound.club URLs are served by the S3 archive gateway."
);
process.exitCode = 1;
export {};

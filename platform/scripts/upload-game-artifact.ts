/** Retired: game, mod and edition packages belong in the private S3 archive. */
console.error(
  "This Blob package uploader is retired. Use Admin Download Mirrors to archive " +
  "verified game, mod and edition packages to private S3; do not host them on Vercel Blob."
);
process.exitCode = 1;
export {};

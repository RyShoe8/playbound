// Catalog sizes are decimal MB. Older clients also pass labels such as "~125000 MB".
export function downloadSize(value: number | string | null | undefined): string {
  const label = String(value ?? "").trim().replace(/^~\s*/, "");
  const match = /^(\d+(?:\.\d+)?)\s*(?:MB)?$/i.exec(label);
  if (!match) return label;
  const mb = Number(match[1]);
  if (!mb || !Number.isFinite(mb)) return "";
  return mb >= 1000 ? Number((mb / 1000).toFixed(1)) + " GB" : mb + " MB";
}

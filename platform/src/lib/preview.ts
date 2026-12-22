// Build-time UI rollout. Only private previews use a separate protocol.
export const launcherScheme = process.env.NEXT_PUBLIC_PLAYBOUND_PREVIEW === "1" ? "playbound-preview" : "playbound";
const areas = ["navigation", "catalog", "library", "party", "hosting"] as const;
const selection = (process.env.NEXT_PUBLIC_PREVIEW_AREAS || areas.join(",")).split(",");
export const previewAreas = process.env.NEXT_PUBLIC_PLAYBOUND_PREVIEW === "1" || process.env.NEXT_PUBLIC_PLAYBOUND_REDESIGN !== "0"
  ? areas.filter(area => selection.includes(area)) : [];
export function inPreview(area: typeof areas[number]) { return previewAreas.includes(area); }

// The official Volleyball Legends gallery returns expiring CDN URLs. Only
// resolve reviewed image IDs. Never accept a destination from the request.
const images = ["131508899534160", "86739252417401", "82725902294083"];
const source = "https://thumbnails.roblox.com/v1/assets?assetIds=" + images.join(",") +
  "&size=768x432&format=Png&isCircular=false";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!images.includes(id)) return new Response(null, { status: 404 });
  try {
    const res = await fetch(source, {
      signal: AbortSignal.timeout(4500), next: { revalidate: 86400 }, redirect: "error"
    });
    if (res.ok) {
      const { data } = await res.json();
      const row = Array.isArray(data) && data.find(item => String(item?.targetId) === id);
      if (row?.state === "Completed" && typeof row.imageUrl === "string" &&
          /^https:\/\/tr\.rbxcdn\.com\/[a-zA-Z0-9_-]+\/768\/432\/Image\/Png\/noFilter$/.test(row.imageUrl)) {
        return new Response(null, { status: 307, headers: {
          Location: row.imageUrl, "Cache-Control": "public, max-age=3600, s-maxage=86400"
        } });
      }
    }
  } catch {
    // Avoid caching a temporary failure or redirecting to an unverified origin.
  }
  return new Response(null, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
}

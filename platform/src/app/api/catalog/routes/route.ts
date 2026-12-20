import { catalogRouteExists, catalogRouteInventory, catalogOfficialRedirect } from "@/lib/catalogRoutes.server";
import { topicDocumentPath, catalogDocumentPath, officialEditionBasePath } from "@/lib/catalogRouteGuard";

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path");
  const official = path !== null && officialEditionBasePath(path);
  if (path !== null && topicDocumentPath(path) !== path && catalogDocumentPath(path) !== path && `${official}/editions/official` !== path) {
    return Response.json({ error: "Invalid catalog path" }, { status: 400 });
  }
  try {
    if (path && official) return Response.json({ version: 1, path, redirectTo: await catalogOfficialRedirect(path) }, { headers: { "Cache-Control": "no-store" } });
    if (path) return Response.json({ version: 1, path, exists: await catalogRouteExists(path) }, { headers: { "Cache-Control": "no-store" } });
    return Response.json({ version: 1, paths: await catalogRouteInventory() }, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60" },
    });
  } catch {
    return Response.json({ error: "Catalog temporarily unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

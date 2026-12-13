import { installerIdentity, publicInstallerResponse } from "@/lib/launcherDownloadResolve";

export async function GET(req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const release = installerIdentity(filename);
  return release ? publicInstallerResponse(req, release.os, filename) : new Response(null, { status: 400 });
}

import { forgeEnrollment } from "@/lib/selfHosted/availability";
import { acceptsDownload, installer } from "@/lib/selfHosted/ubuntuDownload";
export async function GET(req: Request) {
  if (!forgeEnrollment() || !acceptsDownload(new URL(req.url).searchParams))
    return new Response(
      "Link unavailable or expired. Request another in My Servers.",
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  return new Response(installer, {
    headers: {
      "Content-Disposition": 'attachment; filename="playbound-forge.sh"',
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

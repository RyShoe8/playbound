import { canViewAdmin } from "@/lib/adminAccess";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { cookies } from "next/headers";
import { AdminNav } from "@/components/shell/AdminNav";
import { AdminTimezoneCookie } from "@/components/admin/AdminTimezone";
import { ADMIN_TZ_COOKIE } from "@/lib/admin/zonedTime";

// Applies to every /admin/* route. Also disallowed in robots.ts — belt and braces.
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Never prerendered.
 *
 * Admin pages are auth-gated and read live operational data, so a build-time
 * snapshot of one is meaningless — and worse than meaningless when the database
 * is briefly unreachable: /admin/ecommerce threw during static generation and
 * took the entire deploy down with it, on a page no anonymous visitor can even
 * load.
 *
 * Set on the layout so it covers all nineteen admin routes and any added later,
 * rather than relying on each new page to remember.
 *
 * Enforced by connection() rather than `dynamic = "force-dynamic"`, which
 * Cache Components replaces. The prediction above is not hypothetical: dropping
 * the old directive let the build try to prerender these pages again and
 * /admin/analytics/content took the deploy down exactly as described, on the
 * first attempt. connection() stops prerendering at this line, so nothing below
 * it — in the layout or any page under it — runs at build time.
 */

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const session = await getServerSession(authOptions);
  if (!canViewAdmin(session?.user?.role)) redirect("/");

  const adminTz = (await cookies()).get(ADMIN_TZ_COOKIE)?.value ?? null;

  return (
    <div className="admin-workspace">
      <AdminTimezoneCookie current={adminTz ? decodeURIComponent(adminTz) : null} />
      <AdminNav />
      {session?.user?.role === "admin_viewer" && (
        <div role="status" className="border-b border-border bg-secondary/60 px-4 py-3 text-sm text-muted-foreground sm:px-6">
          <strong className="text-foreground">Admin Viewer</strong> · Read-only access. Changes require an Admin account.
        </div>
      )}
      {children}
    </div>
  );
}

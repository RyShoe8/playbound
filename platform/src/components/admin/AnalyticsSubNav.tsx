"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, FileText, Flag, Gamepad2 } from "@/components/icons";

const tabs = [
  { href: "/admin/analytics", label: "Overview", icon: Activity, exact: true },
  { href: "/admin/analytics/gameplay", label: "Player journey", icon: Gamepad2 },
  { href: "/admin/analytics/campaigns", label: "Campaigns", icon: Flag },
  { href: "/admin/analytics/content", label: "Diagnostics", icon: FileText },
];

export function AnalyticsSubNav() {
  const search = useSearchParams();
  const params = new URLSearchParams();
  for (const key of ["days", "tz", "compare"]) {
    const value = search.get(key);
    if (value) params.set(key, value);
  }
  const pathname = usePathname().replace(/^\/new(?=\/|$)/, "") || "/";

  return (
    <div className="border-b border-border/50 bg-card/20">
      <div className="flex flex-wrap gap-1 px-4 py-1.5 sm:px-6 lg:px-8">
        {tabs.map(({ href, label, icon: Icon, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              href={params.size && !href.endsWith("/campaigns") ? href + "?" + params : href}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                active
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Icon className="size-3" />
              {label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

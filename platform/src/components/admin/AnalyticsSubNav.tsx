"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, Users, Coins, FileText, Flag, Gamepad2 } from "@/components/icons";

const tabs = [
  { href: "/admin/analytics", label: "Overview", icon: Activity, exact: true },
  { href: "/admin/analytics/gameplay", label: "Retention", icon: Gamepad2 },
  { href: "/admin/analytics/people", label: "User journeys", icon: Users },
  { href: "/admin/analytics/subscriptions", label: "Subscriptions", icon: Coins },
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
      <div className="grid grid-cols-2 gap-1 px-4 py-1.5 min-[440px]:grid-cols-3 sm:flex sm:flex-wrap sm:px-6 lg:px-8">
        {tabs.map(({ href, label, icon: Icon, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              href={params.size ? href + "?" + params : href}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1.5 text-xs sm:px-3 font-semibold transition-colors ${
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

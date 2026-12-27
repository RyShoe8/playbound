"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { NewSiteShell } from "@/components/new/NewSiteShell";

export function SiteChrome() {
  const pathname = usePathname();
  // Back/Forward restores its own scroll position; only fresh navigations reset.
  const restoring = useRef(false);
  useEffect(() => {
    const onPop = () => { restoring.current = true; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.previewPage = pathname.split("/")[1] || "home";
    // The App Router scrolls the new page's content into view, not the window,
    // so on phones the (non-sticky) header and menu landed off-screen above.
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return <NewSiteShell />;
}

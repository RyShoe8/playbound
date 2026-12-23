"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LibraryBig } from "@/components/icons";
import { cn } from "@/lib/utils";
import { LocateGameButton } from "@/components/LocateGameButton";
import { useLauncherKnown } from "@/components/LauncherKnownContext";
import { useDevice } from "@/hooks/useDevice";
import { shouldOfferLauncher } from "@/lib/mobilePlay";
import { launcherLocateUrl } from "@/lib/launcher";
import { openPlayboundDeepLink } from "@/lib/openPlayboundDeepLink";
import { invalidateLibraryMembership } from "@/hooks/useLibraryMembership";

/**
 * The edition page's one "Add to Library" button.
 *
 * Signed in, it adds the edition to the account library (the same
 * `savedEditions` list the library page uses) and, on a desktop that has the
 * launcher, asks the launcher to find the game on this PC: it scans, then
 * offers the game folder picker. Signed out, it is the launcher hand-off
 * alone. This replaced a separate "Already own it?" button that sat beside
 * it and did the second half.
 */
export function EditionLibraryButton({
  slug,
  editionSlug,
  editionName,
  initiallySaved,
  signedIn,
  size = "md",
}: {
  slug: string;
  editionSlug: string;
  editionName: string;
  initiallySaved: boolean;
  signedIn: boolean;
  size?: "md" | "lg";
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initiallySaved);
  const [busy, setBusy] = useState(false);
  const device = useDevice();
  const launcherKnown = useLauncherKnown();

  const className = cn(
    "inline-flex items-center gap-2 rounded-full border border-border bg-secondary font-bold transition-all hover:bg-secondary/80 active:translate-y-px disabled:opacity-60",
    size === "lg" ? "h-12 px-5 text-base" : "h-9 px-4 text-sm"
  );
  const iconClass = size === "lg" ? "size-5" : "size-4";

  if (!signedIn) {
    return <LocateGameButton slug={slug} size={size} label="Add to Library" />;
  }

  async function toggle() {
    if (busy) return;
    setBusy(true);
    const next = !saved;
    setSaved(next);
    try {
      const res = next
        ? await fetch("/api/library", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug, editionSlug, intent: "save" }),
          })
        : await fetch(
            `/api/library?slug=${encodeURIComponent(slug)}&editionSlug=${encodeURIComponent(editionSlug)}`,
            { method: "DELETE" }
          );
      if (!res.ok) setSaved(!next);
      else {
        invalidateLibraryMembership();
        if (next && launcherKnown && shouldOfferLauncher(device.type)) {
          openPlayboundDeepLink(launcherLocateUrl(slug), { autoDownload: false });
        }
        router.refresh();
      }
    } catch {
      setSaved(!next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void toggle()}
      aria-pressed={saved}
      title={saved ? `Remove ${editionName} from your library` : `Add ${editionName} to your library`}
      className={className}
    >
      {saved ? <Check className={iconClass} /> : <LibraryBig className={iconClass} />}
      {saved ? "In Library" : "Add to Library"}
    </button>
  );
}

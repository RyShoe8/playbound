"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, LibraryBig } from "@/components/icons";
import { invalidateLibraryMembership } from "@/hooks/useLibraryMembership";

const look = "phone-only inline-flex h-12 items-center gap-2 rounded-full border border-border bg-secondary px-6 text-base font-bold disabled:opacity-60";

/**
 * Keeps a game for later from a phone, where the launcher button is not
 * offered. Shown on phones only; the saved game joins the whole library.
 */
export function SaveGameButton({ slug, signedIn, inLibrary }: { slug: string; signedIn: boolean; inLibrary: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!signedIn) return <Link className={look} href={"/login?callbackUrl=" + encodeURIComponent("/games/" + slug)}><LibraryBig className="size-5" />Save</Link>;
  if (inLibrary || saved) return <Link className={look} href="/library"><Check className="size-5" />In your library</Link>;

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/library", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, intent: "save" }),
      });
      if (!response.ok) throw Error();
      setSaved(true);
      invalidateLibraryMembership();
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" className={look} disabled={busy} onClick={() => void save()}>
    <LibraryBig className="size-5" /><span role="status">{busy ? "Saving…" : failed ? "Couldn’t save. Try again" : "Save"}</span>
  </button>;
}

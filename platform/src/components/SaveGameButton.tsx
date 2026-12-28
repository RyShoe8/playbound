"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, LibraryBig } from "@/components/icons";
import { invalidateLibraryMembership, isInLibrary, useLibraryMembership } from "@/hooks/useLibraryMembership";
import { LocateGameButton } from "./LocateGameButton";

const style = "inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-bold disabled:opacity-60";

export function BaseGameActions({ slug, signedIn, returnTo }: { slug: string; signedIn: boolean; returnTo: string }) {
  const membership = useLibraryMembership();
  return <div className="flex flex-wrap items-center gap-2">
    <SaveGameButton key={slug} slug={slug} signedIn={signedIn} inLibrary={isInLibrary(membership, slug)} editionPath={returnTo} />
    <LocateGameButton slug={slug} label="Locate base game" />
  </div>;
}

/**
 * Keeps a game for later from a phone, where the launcher button is not
 * offered. Shown on phones only; the saved game joins the whole library.
 */
export function SaveGameButton({ slug, signedIn, inLibrary, editionPath }: { slug: string; signedIn: boolean; inLibrary: boolean; editionPath?: string }) {
  const look = editionPath ? style : "phone-only " + style;
  const action = editionPath ? "Add base game" : "Save";
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!signedIn) return <Link className={look} href={"/login?callbackUrl=" + encodeURIComponent(editionPath || "/games/" + slug)}><LibraryBig className="size-5" />{action}</Link>;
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
    <LibraryBig className="size-5" /><span role="status">{busy ? "Saving…" : failed ? "Couldn’t save. Try again" : action}</span>
  </button>;
}

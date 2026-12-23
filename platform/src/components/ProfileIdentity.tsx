"use client";

import { Camera, Pencil } from "@/components/icons";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openPicturePicker } from "../../public/library-owned/picturePicker.mjs";
import { MultiPassBadge } from "./MultiPassBadge";
import { SignOutButton } from "./SignOutButton";
import { Avatar } from "./ui/bits";

type Identity = { username: string; image: string | null };
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground hover:brightness-110";
const secondary = button + " border border-border bg-secondary hover:brightness-110";

export function ProfileIdentity({ username, image, role, tester }: Identity & { role: string; tester?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { update } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [editingHere, setEditing] = useState(false);
  const editing = editingHere || params.get("edit") === "1";
  const [name, setName] = useState(username);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const changed = name.trim() !== username;

  useEffect(() => () => dialog.current?.close(), []);

  async function send(body: FormData): Promise<{ error?: string }> {
    const response = await fetch("/api/auth/profile", { method: "PATCH", body });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) return { error: data?.error ?? "Couldn’t save your profile. Try again." };
    await update({ username: data.username }).catch(() => null);
    setSaved(true);
    router.refresh();
    return {};
  }

  function choosePicture() {
    setSaved(false);
    dialog.current = openPicturePicker({
      username, current: image,
      save: (change) => {
        const body = new FormData();
        if ("preset" in change) body.set("preset", change.preset);
        else if ("remove" in change) body.set("removePicture", "1");
        else {
          body.set("picture", change.file);
          body.set("position", String(change.position));
        }
        return send(body);
      },
    });
  }

  function close() {
    setEditing(false);
    setError("");
    if (params.has("edit")) {
      const url = new URL(location.href);
      url.searchParams.delete("edit");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !changed) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    body.set("username", name.trim());
    try {
      const result = await send(body);
      if (result.error) setError(result.error);
      else close();
    } catch {
      setError("Couldn’t reach PlayBound. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gp-identity" aria-label="Player profile">
      <form onSubmit={save} className="flex flex-wrap items-center gap-4">
        <button type="button" aria-label="Choose profile picture" disabled={busy}
          className="relative size-20 shrink-0 rounded-full ring-4 ring-card hover:ring-primary"
          onClick={choosePicture}>
          <Avatar name={(editing && name.trim()) || username} image={image} hue={265} size="xl" />
          <span className="absolute -right-1 bottom-0 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card"><Camera size={15} /></span>
        </button>
        {editing ? (
          <>
            <label className="min-w-0 flex-[1_1_9rem] text-sm font-semibold sm:max-w-xs">
              Username
              <input value={name} onChange={e => setName(e.target.value)} disabled={busy}
                minLength={3} maxLength={20} required pattern="[a-zA-Z0-9_]{3,20}" title="3–20 letters, numbers or underscores"
                className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-base" />
            </label>
            <button type="button" className={secondary} disabled={busy} onClick={choosePicture}>
              {image ? "Change picture" : "Choose picture"}
            </button>
            {error && <p role="alert" className="w-full text-sm text-red-300">{error}</p>}
            <div className="flex w-full items-center gap-2">
              <button type="submit" disabled={busy || !changed} className={primary}>
                {busy ? "Saving…" : "Save changes"}
              </button>
              <button type="button" disabled={busy} className={button} onClick={() => { setName(username); close(); }}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0 flex-[1_1_11rem] [overflow-wrap:anywhere]">
              <h1 className="text-2xl font-extrabold tracking-tight">{username}<MultiPassBadge name={username} /></h1>
              <Link href={"/users/" + encodeURIComponent(username)} className="text-sm text-primary">View player page →</Link>
              {saved && <p role="status" className="text-xs text-play">Profile saved.</p>}
            </div>
            {(role === "admin" || tester) && <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">{role === "admin" ? "Admin" : "Tester"}</span>}
            <div className="flex items-center gap-2">
              <button type="button" className={primary} onClick={() => { setName(username); setEditing(true); setSaved(false); }}><Pencil size={15} />Edit profile</button>
              <SignOutButton />
            </div>
          </>
        )}
      </form>
    </section>
  );
}

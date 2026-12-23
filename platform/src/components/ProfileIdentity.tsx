"use client";

import { Camera, Pencil } from "@/components/icons";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
  const picker = useRef<HTMLInputElement>(null);
  const [editingHere, setEditing] = useState(false);
  const editing = editingHere || params.get("edit") === "1";
  const [name, setName] = useState(username);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [position, setPosition] = useState(50);
  const [axis, setAxis] = useState("");
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const changed = photo || remove || name.trim() !== username;

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  function choose(file?: File) {
    if (!file) return;
    if (!editing) setName(username);
    setSaved(false);
    setEditing(true);
    setError("");
    setRemove(false);
    if (file.size > 4_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhoto(null);
      setError("Choose a JPEG, PNG or WebP up to 4 MB.");
      return;
    }
    setPhoto({ file, url: URL.createObjectURL(file) });
    setPosition(50);
    setAxis("");
  }

  function close() {
    setPhoto(null);
    setRemove(false);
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
    if (photo) {
      body.set("picture", photo.file);
      body.set("position", String(position));
    }
    if (remove) body.set("removePicture", "1");
    try {
      const response = await fetch("/api/auth/profile", { method: "PATCH", body });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        setError(data?.error ?? "Couldn’t save your profile. Try again.");
        return;
      }
      await update({ username: data.username }).catch(() => null);
      close();
      setSaved(true);
      router.refresh();
    } catch {
      setError("Couldn’t reach PlayBound. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gp-identity" aria-label="Player profile">
      <form onSubmit={save} className="flex flex-wrap items-center gap-4">
        <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" disabled={busy}
          onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" aria-label="Choose profile picture" disabled={busy}
          className="relative size-20 shrink-0 rounded-full ring-4 ring-card hover:ring-primary"
          onClick={() => picker.current?.click()}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt="Picture preview" className="size-full rounded-full bg-[#152333] object-cover"
              style={{ objectPosition: `${position}% ${position}%` }}
              onError={() => { setPhoto(null); setError("Couldn’t open this picture. Choose another file."); }}
              onLoad={({ currentTarget: img }) => setAxis(img.naturalHeight === img.naturalWidth ? "" :
                img.naturalHeight > img.naturalWidth ? "vertical" : "horizontal")} />
          ) : <Avatar name={(editing && name.trim()) || username} image={remove ? null : image} hue={265} size="xl" />}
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
            <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
              <button type="button" className={secondary} disabled={busy} onClick={() => picker.current?.click()}>
                {photo || (image && !remove) ? "Change picture" : "Add picture"}
              </button>
              {(photo || image) && <button type="button" className="min-h-10 text-sm font-semibold hover:underline" disabled={busy}
                onClick={() => { setError(""); if (photo) setPhoto(null); else setRemove(!remove); }}>
                {photo ? "Discard upload" : remove ? "Undo removal" : "Remove picture"}
              </button>}
            </div>
            {photo && axis && <label className="flex w-full items-center gap-3 text-sm">
              Adjust {axis} crop
              <input type="range" min={0} max={100} value={position} disabled={busy}
                onChange={e => setPosition(Number(e.target.value))} className="min-w-0 max-w-48 flex-1 accent-primary" />
            </label>}
            <p className="w-full text-xs text-muted-foreground">JPEG, PNG or WebP up to 4 MB. We automatically check pictures before they go public.</p>
            {error && <p role="alert" className="w-full text-sm text-red-300">{error}</p>}
            <div className="flex w-full items-center gap-2">
              <button type="submit" disabled={busy || !changed} className={primary}>
                {busy ? photo ? "Checking picture…" : "Saving…" : "Save changes"}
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

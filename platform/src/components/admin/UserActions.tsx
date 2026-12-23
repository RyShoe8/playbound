"use client";

import { isUploadedPicture } from "@/lib/avatarUrl";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type AdminUserRow = {
  id: string;
  username: string;
  image: string | null;
  email: string;
  role: "user" | "developer" | "admin_viewer" | "admin";
  tester: boolean;
  emailVerified: boolean;
  signupMethod: "Google" | "Standard" | "Unknown";
  disabled: boolean;
  createdAt: string | null;
};

export function UserActions({
  user,
  currentUserId,
}: {
  user: AdminUserRow;
  currentUserId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState("");
  const isSelf = user.id === currentUserId;

  async function patch(body: { role?: AdminUserRow["role"]; tester?: boolean; disabled?: boolean }) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Update failed");
        setBusy(false);
        return;
      }
      router.refresh();
      setBusy(false);
    } catch {
      setError("Couldn't reach the server.");
      setBusy(false);
    }
  }

  async function removePicture() {
    const image = user.image;
    if (!image || !confirm(`Remove ${user.username}’s picture? They’ll be notified that it was inappropriate.`)) return;
    setBusy(true);
    setError("");
    try {
      const revision = new URL(image, location.origin).searchParams.get("v");
      const res = await fetch(`/api/admin/users/${user.id}/avatar?v=${revision}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Couldn’t remove this picture.");
        return;
      }
      setRemoved(image);
      router.refresh();
    } catch {
      setError("Couldn’t reach the server.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Permanently delete ${user.username}? Their posts stay as “Deleted user” content.`)) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Delete failed");
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {isUploadedPicture(user.image) && removed !== user.image && !isSelf && (
          <button type="button" disabled={busy} onClick={removePicture}
            className="rounded-full border border-destructive/40 px-2.5 py-1 text-[11px] font-bold text-destructive disabled:opacity-60">
            Remove picture
          </button>
        )}
        {removed && (!user.image || user.image === removed) && <span role="status">Picture removed and user notified.</span>}
        {user.role !== "admin" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ role: "admin" })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Make admin
          </button>
        ) : null}
        {user.role !== "admin_viewer" ? (
          <button
            type="button"
            disabled={busy || isSelf}
            onClick={() => patch({ role: "admin_viewer" })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Make Admin Viewer
          </button>
        ) : null}
        {user.role !== "user" ? (
          <button
            type="button"
            disabled={busy || isSelf}
            onClick={() => patch({ role: "user" })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Demote
          </button>
        ) : null}
        {user.tester ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ tester: false })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Remove tester
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ tester: true })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Make tester
          </button>
        )}
        {user.disabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ disabled: false })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Enable
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || isSelf}
            onClick={() => patch({ disabled: true })}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold disabled:opacity-60"
          >
            Disable
          </button>
        )}
        <button
          type="button"
          disabled={busy || isSelf}
          onClick={remove}
          className="rounded-full border border-destructive/40 px-2.5 py-1 text-[11px] font-bold text-destructive disabled:opacity-60"
        >
          Delete
        </button>
      </div>
      {error && <p className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

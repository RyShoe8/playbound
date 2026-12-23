"use client";

import { useEffect, useState } from "react";
import { clearMyHardwareProfile, getMyHardwareProfile } from "@/lib/hardware/clientProfile";
import { useTelemetry } from "@/lib/telemetry";
import { CheckCompatibilityCta } from "@/components/hardware/CheckCompatibilityCta";

const profileAction = "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-border px-4 py-2 text-center text-sm font-bold leading-5 disabled:opacity-60";

type ProfileView = {
  collectedAt: string;
  updatedAt?: string | null;
  os: { family?: string; name?: string | null; version?: string | null; arch?: string };
  cpu: {
    displayName?: string | null;
    cores?: number | null;
    threads?: number | null;
    tier?: string;
  };
  gpus: Array<{ displayName?: string | null; vramMB?: number | null; tier?: string }>;
  primaryGpuIndex: number | null;
  memory: { totalMB?: number | null };
  storage?: {
    installDrive?: { freeMB?: number | null; type?: string | null; mount?: string | null } | null;
  };
  detectionErrors?: string[];
};

function formatRam(mb?: number | null) {
  if (mb == null) return "Unknown";
  if (mb >= 1024) return `${Math.round(mb / 1024)} GB`;
  return `${mb} MB`;
}

function relativeDay(iso?: string | null) {
  if (!iso) return "Unknown";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "Unknown";
  const days = Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(iso).toLocaleDateString();
}

export function HardwareProfileCard() {
  const { track } = useTelemetry();
  const [profile, setProfile] = useState<ProfileView | null | undefined>(undefined);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await getMyHardwareProfile();
        if (cancelled) return;
        setProfile((res.profile as ProfileView | null) ?? null);
      } catch {
        if (!cancelled) setProfile(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function removeProfile() {
    setBusy(true);
    setMsg("");
    try {
      // Delete the device this card is showing — reads fall back to the
      // account's latest PC, so deleting a fixed row could leave it visible.
      const deviceId = (profile as { deviceId?: string } | null | undefined)?.deviceId;
      const res = await fetch(
        `/api/hardware/profile${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ""}`,
        { method: "DELETE" }
      );
      clearMyHardwareProfile();
      if (!res.ok) {
        setMsg("Couldn’t delete hardware profile.");
        return;
      }
      setProfile(null);
      setMsg("Hardware profile removed.");
    } catch {
      setMsg("Couldn’t reach the server.");
    } finally {
      setBusy(false);
    }
  }

  if (profile === undefined) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="text-lg font-extrabold tracking-tight">Your Gaming PC</h2>
        <p className="mt-2 text-sm text-muted-foreground">Loading…</p>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="text-lg font-extrabold tracking-tight">Your Gaming PC</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Open the PlayBound launcher while signed in to automatically check games against your PC.
          Hardware details stay private to your account.
        </p>
        <CheckCompatibilityCta
          surface="profile"
          signedInLabel="Open PlayBound to sync your PC"
          guestLabel="Get the launcher"
        />
        {msg ? <p className="mt-2 text-xs text-muted-foreground">{msg}</p> : null}
      </section>
    );
  }

  const gpuIdx = profile.primaryGpuIndex ?? 0;
  const gpu = profile.gpus[gpuIdx] || profile.gpus[0];

  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-extrabold tracking-tight">Your Gaming PC</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Last checked: {relativeDay(profile.collectedAt)}. Not shown on your public profile.
      </p>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">CPU</dt>
          <dd className="mt-0.5 text-sm font-semibold">{profile.cpu.displayName || "Unknown"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">GPU</dt>
          <dd className="mt-0.5 text-sm font-semibold">{gpu?.displayName || "Unknown"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Memory</dt>
          <dd className="mt-0.5 text-sm font-semibold">{formatRam(profile.memory.totalMB)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Operating System
          </dt>
          <dd className="mt-0.5 text-sm font-semibold capitalize">
            {[profile.os.name || profile.os.family, profile.os.version].filter(Boolean).join(" ") ||
              "Unknown"}
          </dd>
        </div>
      </dl>

      <details
        className="mt-4"
        onToggle={(e) => {
          if ((e.target as HTMLDetailsElement).open) {
            track("hardware_details_expanded", {});
          }
        }}
      >
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground">
          Advanced details
        </summary>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li>
            Arch: {profile.os.arch || "unknown"} · CPU tier: {profile.cpu.tier || "unknown"}
            {gpu?.tier ? ` · GPU tier: ${gpu.tier}` : ""}
          </li>
          {profile.cpu.cores ? (
            <li>
              Cores/threads: {profile.cpu.cores}
              {profile.cpu.threads ? ` / ${profile.cpu.threads}` : ""}
            </li>
          ) : null}
          {gpu?.vramMB ? <li>VRAM: {formatRam(gpu.vramMB)}</li> : null}
          {profile.gpus.length > 1 ? (
            <li>
              GPUs detected:{" "}
              {profile.gpus.map((g) => g.displayName || "Unknown").join(", ")}
            </li>
          ) : null}
          {profile.storage?.installDrive?.mount ? (
            <li>
              Install drive {profile.storage.installDrive.mount}:{" "}
              {formatRam(profile.storage.installDrive.freeMB)} free
              {profile.storage.installDrive.type
                ? ` (${profile.storage.installDrive.type})`
                : ""}
            </li>
          ) : null}
        </ul>
      </details>

      <div className="mt-4 grid max-w-md grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] items-start gap-2">
        <CheckCompatibilityCta
          wrapperClassName="min-w-0 space-y-2"
          surface="profile"
          signedInLabel="Refresh in launcher"
          guestLabel="Get the launcher"
          className={`${profileAction} bg-secondary hover:bg-secondary/70`}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void removeProfile()}
          className={`${profileAction} text-destructive hover:bg-destructive/10`}
        >
          {busy ? "Removing…" : "Remove PC details"}
        </button>
      </div>
      {msg ? <p className="mt-2 text-xs text-muted-foreground">{msg}</p> : null}
    </section>
  );
}

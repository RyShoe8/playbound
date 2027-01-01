"use client";

import { inPreview } from "@/lib/preview";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Bell } from "@/components/icons";
import { CADENCE } from "@/lib/realtime/cadence";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { useFriendsStore } from "@/stores/friendsStore";
import { closedInvite, canJoinParty } from "../../../public/library-owned/notificationState.mjs";
import { LocalTime } from "@/components/LocalTime";

type NotifItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string;
  readAt: string | null;
  createdAt: string;
  meta?: {
    inviteId?: string;
    partyInviteId?: string;
    expiresAt?: string;
    inviteStatus?: string;
    gameSlug?: string;
    actions?: string[];
    fromUserId?: string;
    partyId?: string;
    partyRequest?: boolean;
  };
};

/** Notification types that count as play activity for conversion measurement. */
const PLAY_NOTIFICATION_TYPES = new Set([
  "play_invite",
  "play_invite_accepted",
  "play_invite_declined",
  "friend_started_playing",
  "friend_looking_for_players",
]);

/**
 * Fires play_notification_shown once per notification that the user actually
 * sees, pairing with the existing play_notification_clicked so the two can be
 * compared.
 *
 * Rendered only while the panel is open, and de-duplicated by notification id
 * through a ref owned by the bell — the list re-renders on every poll, so
 * tracking on render alone would emit the same impression repeatedly and make
 * any click-through rate meaningless.
 */
function NotificationsShownTracker({
  open,
  items,
  shownRef,
}: {
  open: boolean;
  items: NotifItem[];
  shownRef: React.RefObject<Set<string>>;
}) {
  useEffect(() => {
    if (!open) return;
    const fresh = items.filter(
      (n) => PLAY_NOTIFICATION_TYPES.has(n.type) && !shownRef.current.has(n.id)
    );
    if (fresh.length === 0) return;
    for (const n of fresh) shownRef.current.add(n.id);
    void import("@/lib/telemetry").then(({ telemetry }) => {
      for (const n of fresh) {
        telemetry.track("play_notification_shown", {
          notificationType: n.type,
          gameSlug: n.meta?.gameSlug,
          unread: !n.readAt,
        });
      }
    });
  }, [open, items, shownRef]);

  return null;
}

/**
 * In-app notification bell. Also starts friends-request polling so Incoming
 * badges update without visiting /friends.
 */
export function NotificationBell() {
  const { status } = useSession();
  const startPolling = useFriendsStore((s) => s.startRequestsPolling);
  const stopPolling = useFriendsStore((s) => s.stopRequestsPolling);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotifItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [joinError, setJoinError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<Set<string>>(new Set());

  /**
   * The badge needs `unreadCount` every pass; the list is only rendered while
   * the panel is open. Polling the cheap form when it is closed keeps the badge
   * exactly as fresh while skipping fifty documents nobody is looking at.
   */
  const refresh = useCallback(async (full: boolean) => {
    try {
      const res = await fetch(full ? "/api/notifications" : "/api/notifications?count=1");
      if (!res.ok) return;
      const data = await res.json();
      // Only a full read carries items; a count-only reply must not blank them.
      if (full) setItems(data.items || []);
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch {
      /* ignore */
    }
  }, []);

  // Read by the poll timer so the cadence never restarts on open/close.
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (status !== "authenticated") {
      stopPolling();
      return;
    }
    startPolling(30000);
    const kickoff = window.setTimeout(() => void refresh(false), 0);
    return () => {
      clearTimeout(kickoff);
      stopPolling();
    };
  }, [status, startPolling, stopPolling, refresh]);

  /*
   * The bell sits in the shell, so it polls on every page for as long as the
   * tab exists — including tabs nobody has looked at since this morning. It
   * was the single largest source of idle traffic on the site: one request
   * every 10s forever, each one an auth lookup plus its reads. Gating on
   * visibility leaves an open tab costing nothing until it is looked at, and
   * the refresh on becoming visible means the count is right by the time the
   * user can read it.
   */
  useVisiblePolling(
    () => refresh(openRef.current),
    status === "authenticated" ? CADENCE.notificationPollMs : null
  );

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  if (status !== "authenticated") return null;

  async function markRead(id?: string, all?: boolean) {
    try {
      const res = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(all ? { all: true } : { id }),
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(Number(data.unreadCount) || 0);
        if (all) {
          setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
        } else if (id) {
          setItems((prev) =>
            prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n))
          );
        }
      }
    } catch {
      /* ignore */
    }
  }

  function declineButton(n: NotifItem, inviteId: string) {
    return (
      <button
        type="button"
        className="rounded-md border border-border bg-secondary px-2.5 py-1 text-[11px] font-bold"
        onClick={async () => {
          try {
            if (closedInvite(n)) return void refresh(true);
            const response = await fetch(`/api/play-invites/${encodeURIComponent(inviteId)}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "decline" }),
            });
            if (!response.ok) {
              setJoinError("Could not decline the invitation.");
              return void refresh(true);
            }
            void import("@/lib/telemetry").then(({ telemetry }) =>
              telemetry.track("play_invite_declined", {
                inviteId,
                gameSlug: n.meta?.gameSlug,
              })
            );
            if (!n.readAt) await markRead(n.id);
            void refresh(true);
          } catch {
            setJoinError("Could not decline the invitation.");
          }
        }}
      >
        Decline
      </button>
    );
  }

  return (
    <div className="pb-inbox relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          // Opening is the first time the list is actually needed.
          if (!open) void refresh(true);
        }}
        className="relative rounded-full p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        aria-label={inPreview("navigation") ? "Inbox" : "Notifications"}
        title={inPreview("navigation") ? "Inbox" : "Notifications"}
      >
        <Bell className="size-5" />
        {unreadCount > 0 ? (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="pb-inbox-popover absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <NotificationsShownTracker open={open} items={items} shownRef={shownRef} />
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="text-sm font-bold">{inPreview("navigation") ? "Inbox" : "Notifications"}</p>
            {unreadCount > 0 ? (
              <button
                type="button"
                className="text-xs font-semibold text-primary hover:underline"
                onClick={() => void markRead(undefined, true)}
              >
                Mark all read
              </button>
            ) : null}
          </div>
          {joinError ? (
            <p className="border-b border-border px-3 py-2 text-xs text-destructive" role="alert">
              {joinError} {joinError === "Sign in again to join this party." ? (
                <Link href="/login?callbackUrl=%2Ffriends" className="font-semibold underline">Sign in</Link>
              ) : null}
            </p>
          ) : null}
          <ul className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">No notifications yet.</li>
            ) : (
              items.map((n) => (
                <li key={n.id} className={!n.readAt ? "bg-primary/5" : undefined}>
                  <div className="px-3 py-2.5">
                    <Link
                      href={closedInvite(n) ? "/friends" : n.href || "/friends"}
                      className="block hover:opacity-90"
                      onClick={() => {
                        if (!n.readAt) void markRead(n.id);
                        setOpen(false);
                        void import("@/lib/telemetry").then(({ telemetry }) =>
                          telemetry.track("play_notification_clicked", {
                            type: n.type,
                            gameSlug: n.meta?.gameSlug,
                          })
                        );
                      }}
                    >
                      <p className="text-sm font-semibold">{n.title}</p>
                      {n.body ? <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p> : null}
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        <LocalTime value={n.createdAt} />
                      </p>
                    </Link>
                    {closedInvite(n) ? (
                      <span className="text-xs text-muted-foreground">{closedInvite(n)}</span>
                    ) : n.type === "play_invite" && n.meta?.inviteId ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="rounded-md bg-play px-2.5 py-1 text-[11px] font-bold text-play-foreground"
                          onClick={async () => {
                            try {
                              if (closedInvite(n)) return void refresh(true);
                              const res = await fetch(
                                `/api/play-invites/${encodeURIComponent(n.meta!.inviteId!)}`,
                                {
                                  method: "POST",
                                  headers: { "content-type": "application/json" },
                                  body: JSON.stringify({ action: "accept" }),
                                }
                              );
                              const result = await res.json().catch(() => ({}));
                              if (res.ok) {
                                void import("@/lib/telemetry").then(({ telemetry }) =>
                                  telemetry.track("play_invite_accepted", {
                                    inviteId: n.meta?.inviteId,
                                    gameSlug: n.meta?.gameSlug,
                                  })
                                );
                                if (!n.readAt) void markRead(n.id);
                                setOpen(false);
                                window.location.href = result.party?.id
                                  ? `/party/${encodeURIComponent(result.party.id)}`
                                  : n.href || (n.meta?.gameSlug
                                    ? `/games/${encodeURIComponent(n.meta.gameSlug)}`
                                    : "/friends");
                              } else {
                                setJoinError(result.error || "Could not accept the invitation.");
                                void refresh(true);
                              }
                            } catch {
                              setJoinError("Could not accept the invitation.");
                            }
                          }}
                        >
                          {n.meta?.partyRequest ? "Start Party" : "Play"}
                        </button>
                        {declineButton(n, n.meta.inviteId)}
                      </div>
                    ) : canJoinParty(n) || n.meta?.actions?.includes("join") ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="min-h-11 rounded-md bg-play px-3 py-2 text-sm font-bold text-play-foreground hover:brightness-110"
                          onClick={async () => {
                            if (closedInvite(n)) return void refresh(true);
                            setJoinError(null);
                            try {
                              if (n.meta?.partyId) {
                                const { usePartyStore } = await import("@/stores/partyStore");
                                const joined = await usePartyStore.getState().joinParty(n.meta.partyId);
                                if (!joined) {
                                  const error = usePartyStore.getState().error || "Could not join the party. Try again.";
                                  setJoinError(/unauthorized|HTTP 401/i.test(error)
                                    ? "Sign in again to join this party." : error);
                                  return;
                                }
                              }
                              if (!n.readAt) void markRead(n.id);
                              setOpen(false);
                              window.location.href = n.href || "/friends";
                            } catch (error) {
                              setJoinError(error instanceof Error ? error.message : "Could not join the party. Try again.");
                            }
                          }}
                        >
                          {n.meta?.partyId ? "Join party" : "Join"}
                        </button>
                        {n.meta?.partyInviteId && declineButton(n, n.meta.partyInviteId)}
                      </div>
                    ) : null}
                  </div>
                </li>
              ))
            )}
          </ul>
          <div className="border-t border-border px-3 py-2">
            <Link
              href="/friends"
              className="text-xs font-semibold text-primary hover:underline"
              onClick={() => setOpen(false)}
            >
              Open Friends
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

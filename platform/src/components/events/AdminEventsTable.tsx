"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SerializedEvent } from "@/lib/events/serialize";
import { EventLocalWhen } from "@/components/LocalTime";

export function AdminEventsTable({
  events,
  canManage,
}: {
  canManage: boolean;
  events: (SerializedEvent & {
    rawStatus?: string;
    hostingStatus?: string | null;
  })[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  const [error, setError] = useState("");
  async function patch(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    try {
      setError("");
      const result = await fetch(`/api/events/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!result.ok)
        throw Error(
          (await result.json().catch(() => null))?.error ||
            "Event update failed. Try again.",
        );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change event.");
    } finally {
      setBusyId(null);
    }
  }

  async function generateBracket(id: string) {
    setBusyId(id);
    try {
      setError("");
      const result = await fetch(`/api/events/${id}/tournament`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "generate_bracket" }),
      });
      if (!result.ok)
        throw Error(
          (await result.json().catch(() => null))?.error ||
            "Event update failed. Try again.",
        );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change event.");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteEvent(id: string) {
    if (!confirm("Are you sure you want to permanently delete this event?"))
      return;
    setBusyId(id);
    try {
      setError("");
      const result = await fetch(`/api/events/${id}`, {
        method: "DELETE",
      });
      if (!result.ok)
        throw Error(
          (await result.json().catch(() => null))?.error ||
            "Event update failed. Try again.",
        );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change event.");
    } finally {
      setBusyId(null);
    }
  }

  if (!events.length) {
    return <p className="text-sm text-muted-foreground">No events yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      {error && (
        <p className="p-3 text-red-500" role="alert">
          {error}
        </p>
      )}
      <table className="w-full max-md:[&_thead]:hidden max-md:[&_tr]:grid max-md:[&_tr]:p-2 max-md:[&_td]:py-1 text-left text-sm">
        <thead className="border-b border-border bg-secondary/40 text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Event</th>
            <th className="px-3 py-2">When</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Hosting</th>
            <th className="px-3 py-2">Going</th>
            <th className="px-3 py-2">Actions</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} className="border-b border-border/70">
              <td className="px-3 py-2">
                <Link
                  href={`/events/${e.id}`}
                  className="font-semibold hover:underline"
                >
                  {e.title}
                </Link>
                <p className="text-xs capitalize text-muted-foreground">
                  {String(e.eventType).replace(/_/g, " ")}
                  {e.editionSlug && " · " + e.editionSlug}{" "}
                  {e.featured ? " · featured" : ""}
                </p>
              </td>
              <td className="px-3 py-2 text-xs text-muted-foreground">
                <EventLocalWhen startsAt={e.startsAt} endsAt={e.endsAt} />
              </td>
              <td className="px-3 py-2 text-xs capitalize">
                {e.status.replaceAll("_", " ")}
              </td>
              <td className="px-3 py-2 text-xs text-muted-foreground">
                {e.hostingStatus || "—"}
              </td>
              <td className="px-3 py-2">{e.counts?.going ?? 0} going</td>
              <td className="px-3 py-2">
                {canManage && (
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      href={`/admin/events/${e.id}/edit`}
                      className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-secondary"
                    >
                      Edit
                    </Link>
                    <details>
                      <summary className="cursor-pointer px-2 py-1">
                        More
                      </summary>
                      <div className="grid gap-2 py-2">
                        <button
                          type="button"
                          disabled={busyId === e.id}
                          onClick={() =>
                            void patch(e.id, { featured: !e.featured })
                          }
                          className="rounded-md border border-border px-2 py-1 text-xs font-semibold"
                        >
                          {e.editionSlug && " · " + e.editionSlug}{" "}
                          {e.featured ? "Unfeature" : "Feature"}
                        </button>
                        {e.eventType === "tournament" ? (
                          <button
                            type="button"
                            disabled={busyId === e.id}
                            onClick={() => void generateBracket(e.id)}
                            className="rounded-md border border-border px-2 py-1 text-xs font-semibold"
                          >
                            Generate bracket
                          </button>
                        ) : null}
                        {e.status !== "cancelled" ? (
                          <button
                            type="button"
                            disabled={busyId === e.id}
                            onClick={() => {
                              if (
                                confirm(
                                  "Cancel this event and release its reservation? People who RSVP’d will be notified.",
                                )
                              )
                                void patch(e.id, { cancel: true });
                            }}
                            className="rounded-md border border-destructive/40 px-2 py-1 text-xs font-semibold text-destructive"
                          >
                            Cancel
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busyId === e.id}
                          onClick={() => void deleteEvent(e.id)}
                          className="rounded-md border border-destructive/40 px-2 py-1 text-xs font-semibold text-destructive hover:bg-destructive/10"
                        >
                          Delete
                        </button>
                      </div>
                    </details>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

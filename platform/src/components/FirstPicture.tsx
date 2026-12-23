"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { openPicturePicker } from "../../public/library-owned/picturePicker.mjs";
import { PROFILE_PICTURES } from "../../public/library-owned/profilePictures.mjs";
import { pictureForm } from "@/lib/pictureForm";
import { PICTURE_TICKET_HEADER } from "@/lib/pictureTicketHeader";

/**
 * The picture step at the end of signing up. It starts on a random crafted
 * picture, so one tap is enough. `ticket` stands in for a session when the
 * player has confirmed their email but not signed in yet.
 */
export function FirstPicture({ username, ticket, onDone }: {
  username: string;
  ticket?: string;
  onDone: (saved: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const done = useEffectEvent(onDone);

  useEffect(() => {
    const chooser = openPicturePicker({
      into: host.current!,
      username,
      current: null,
      suggest: PROFILE_PICTURES[Math.floor(Math.random() * PROFILE_PICTURES.length)].id,
      closeLabel: "Skip for now",
      onClose: (saved) => done(saved),
      save: async (change) => {
        const response = await fetch("/api/auth/profile", {
          method: "PATCH",
          body: pictureForm(change),
          headers: ticket ? { [PICTURE_TICKET_HEADER]: ticket } : undefined,
        });
        const data = await response.json().catch(() => null);
        return response.ok && data?.success ? {} : { error: data?.error ?? "Couldn’t save your picture. Try again." };
      },
    });
    return () => chooser.remove();
  }, [username, ticket]);

  return <div ref={host} className="w-full" />;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { usePartyStore } from "@/stores/partyStore";
import "./partyVoiceDock.css";

export function openPartyVoice(party: string) {
  window.dispatchEvent(new CustomEvent("pb-open-party-voice", { detail: party }));
}

// The shell owns one local call document. Collapsing, route changes and
// party re-renders must leave its media tracks and AudioContext intact.
export function PartyVoiceDock() {
  const { data, status } = useSession();
  const owner = data?.user?.id;
  const active = usePartyStore((s) => s.activeParty);
  const frame = useRef<HTMLIFrameElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [call, setCall] = useState<{ party: string; owner: string; generation: number } | null>(null);
  const [small, setSmall] = useState(false);
  const valid =
    call &&
    owner === call.owner &&
    status === "authenticated" &&
    active?.id === call.party &&
    active.voiceEnabled !== false &&
    active.status !== "ended";

  useEffect(() => {
    function open(event: Event) {
      const party = (event as CustomEvent<string>).detail;
      if (!owner || active?.id !== party || !active.nativeVoice) return;
      trigger.current = document.activeElement as HTMLElement;
      setSmall(false);
      if (valid) {
        frame.current?.contentWindow?.postMessage({ type: "pb-voice", action: "expand" }, location.origin);
        frame.current?.focus();
      } else setCall({ party, owner, generation: 0 });
    }
    function receive(event: MessageEvent) {
      if (
        !frame.current ||
        event.source !== frame.current.contentWindow ||
        event.origin !== location.origin ||
        event.data?.type !== "pb-voice"
      )
        return;
      switch (event.data.action) {
        case "retry":
          setCall((prev) => prev && { ...prev, generation: prev.generation + 1 });
          break;
        case "expand":
          setSmall(false);
          break;
        case "collapse":
          setSmall(true);
          trigger.current?.focus();
          break;
        case "close":
          setCall(null);
          trigger.current?.focus();
          break;
      }
    }
    window.addEventListener("pb-open-party-voice", open);
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("pb-open-party-voice", open);
      window.removeEventListener("message", receive);
    };
  }, [active, owner, valid]);

  useEffect(() => {
    if (!valid) return;
    document.documentElement.setAttribute("data-party-voice", "");
    window.dispatchEvent(new Event("pb-voice-change"));
    return () => {
      document.documentElement.removeAttribute("data-party-voice");
      window.dispatchEvent(new Event("pb-voice-change"));
    };
  }, [valid]);

  // Discard an expired join intent permanently. Never auto-join on sign-in.
  if (call && !valid) setCall(null);
  if (!valid) return null;
  return (
    <iframe
      ref={frame}
      key={call.generation}
      title="Party voice and screen sharing"
      className="pb-voice-dock"
      data-compact={small}
      src="/library-owned/voice/index.html"
      allow="microphone 'self'; display-capture 'self'; autoplay 'self'; fullscreen 'self'"
      onLoad={(e) =>
        e.currentTarget.contentWindow?.postMessage(
          { type: "pb-voice", action: "start", party: call.party },
          location.origin,
        )
      }
    />
  );
}

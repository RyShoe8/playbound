"use client";
import { useCallback, useEffect, useState } from "react";

export type Account = {
  signedIn: boolean;
  active: boolean;
  additionalPartySlots: number;
  paidSeats: number;
  subscribed: boolean;
  status: string;
  periodEnd?: string;
  cancelAtEnd: boolean;
  nextSeats?: number;
  grantUntil?: string;
  graceUntil?: string;
  pendingUpgrade?: boolean;
};

/** The signed-in person's membership, and everything they can do to it. */
export function usePass(enabled: boolean) {
  const [account, setAccount] = useState<Account>();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const request = useCallback(async function request(action = "me", seats?: number) {
    setPending(true);
    setNotice("");
    try {
      const res = await fetch(
        "/api/multi-pass/" + action,
        action === "me"
          ? { cache: "no-store" }
          : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seats }) },
      );
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      if (action === "me") setAccount(result);
      else {
        history.replaceState(null, "", "/multi-pass" + location.hash);
        await request();
        window.dispatchEvent(new Event("multi-pass-changed"));
      }
    } catch {
      setNotice("We couldn’t refresh your membership. Check billing before trying again.");
    } finally {
      setPending(false);
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(
      () => void request(/([?&])(checkout=success|billing=return)(&|$)/.test(location.search) ? "sync" : "me"),
      0,
    );
    return () => clearTimeout(timer);
  }, [enabled, request]);
  return { account, notice, pending, request };
}
export type Pass = ReturnType<typeof usePass>;

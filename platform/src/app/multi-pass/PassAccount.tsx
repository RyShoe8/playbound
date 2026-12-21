"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MultiPassMark } from "@/components/MultiPassBadge";

type Account = {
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
  games: { slug: string; title: string; included: boolean; owned: boolean }[];
};
const button =
  "rounded-xl bg-secondary px-4 py-3 text-sm font-bold disabled:opacity-60";
export function PassAccount({
  base,
  plans,
}: {
  base: number;
  plans: { seats: number; cents: number; available: boolean }[];
}) {
  const [account, setAccount] = useState<Account>();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const request = useCallback(async function request(
    action = "me",
    seats?: number,
  ) {
    setPending(true);
    setNotice("");
    try {
      const res = await fetch(
        "/api/multi-pass/" + action,
        action === "me"
          ? { cache: "no-store" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ seats }),
            },
      );
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      if (action === "me") setAccount(result);
      else {
        history.replaceState(null, "", "/multi-pass");
        await request();
        window.dispatchEvent(new Event("multi-pass-changed"));
      }
    } catch {
      setNotice(
        "We couldn’t refresh your membership. Check billing before trying again.",
      );
    } finally {
      setPending(false);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(
      () =>
        void request(
          /([?&])(checkout=success|billing=return)(&|$)/.test(location.search)
            ? "sync"
            : "me",
        ),
      0,
    );
    return () => clearTimeout(timer);
  }, [request]);
  return (
    <div className="space-y-6">
      {notice && (
        <p role="alert">
          {notice}{" "}
          <button className="underline" onClick={() => request()}>
            Refresh
          </button>
        </p>
      )}
      {account && (account.subscribed || account.active) && (
        <section className="rounded-2xl border border-border p-5">
          <h2 className="font-bold">
            <MultiPassMark />{" "}
            {account.active
              ? "Your pass · +" + account.additionalPartySlots + " seats"
              : "Payment required"}
          </h2>
          {account.grantUntil && (
            <p>
              Complimentary access through{" "}
              {new Date(account.grantUntil).toLocaleDateString()}
            </p>
          )}
          {account.subscribed && (
            <>
              <p role="status" className="my-3 text-sm">
                {account.pendingUpgrade
                  ? "Your upgrade is awaiting payment. Your current slots are still available. Open Billing & invoices to finish payment."
                  : account.status === "past_due" &&
                      account.graceUntil &&
                      new Date(account.graceUntil) > new Date()
                    ? "Your renewal payment failed. Update your payment method by " +
                      new Date(account.graceUntil).toLocaleString() +
                      " to keep your benefits."
                    : account.status !== "active"
                      ? "Check Billing & invoices to resolve your payment, then refresh your status."
                      : account.cancelAtEnd
                        ? "Your paid plan ends on " +
                          new Date(account.periodEnd!).toLocaleDateString() +
                          "."
                        : account.nextSeats
                          ? "Your plan changes to +" +
                            account.nextSeats +
                            " slots on " +
                            new Date(account.periodEnd!).toLocaleDateString() +
                            "."
                          : "Your plan renews on " +
                            new Date(account.periodEnd!).toLocaleDateString() +
                            "."}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={pending}
                  className={button}
                  onClick={() => request("portal")}
                >
                  Billing &amp; invoices
                </button>
                <button
                  disabled={pending}
                  className={button}
                  onClick={() => request("sync")}
                >
                  Refresh status
                </button>
                <button
                  disabled={pending}
                  className={button}
                  onClick={() => {
                    if (
                      account.cancelAtEnd ||
                      confirm(
                        "End your membership after the current billing period?",
                      )
                    )
                      void request(
                        account.cancelAtEnd ? "reactivate" : "cancel",
                      );
                  }}
                >
                  {account.cancelAtEnd ? "Resume renewal" : "Cancel renewal"}
                </button>
              </div>
            </>
          )}
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const current = account?.subscribed && p.seats === account.paidSeats;
          const change = account?.subscribed;
          const scheduled = change && account.nextSeats === p.seats;
          const label = scheduled
            ? "Scheduled"
            : current
              ? account.nextSeats
                ? "Keep current plan"
                : "Current plan"
              : !p.available
                ? "Enrollment closed"
                : !account?.signedIn
                  ? "Sign in to join"
                  : !change
                    ? "Get Multi Pass"
                    : p.seats > account.paidSeats
                      ? "Upgrade"
                      : "Downgrade";
          return (
            <section
              key={p.seats}
              className="rounded-2xl border border-border bg-card p-6"
            >
              <h3 className="font-bold">
                <MultiPassMark size={24} /> Multi Pass +{p.seats}
              </h3>
              <p className="my-5 text-4xl font-black tracking-tight">
                ${p.cents / 100}
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  / month
                </span>
              </p>
              <p className="mb-5 text-sm">
                {p.seats} extra slots · {base + p.seats} total seats
              </p>
              <button
                className="w-full rounded-xl bg-[#ffab51] px-3 py-3 font-bold text-[#141826] disabled:bg-secondary disabled:text-muted-foreground"
                disabled={
                  pending ||
                  !account ||
                  (!p.available && !(current && account.nextSeats)) ||
                  !!scheduled ||
                  (account.subscribed &&
                    (account.status !== "active" ||
                      !!account.pendingUpgrade)) ||
                  account.cancelAtEnd ||
                  !!(current && !account.nextSeats)
                }
                onClick={() => {
                  if (!account?.signedIn) {
                    router.push("/login?callbackUrl=/multi-pass");
                    return;
                  }
                  if (
                    change &&
                    !confirm(
                      current
                        ? "Remove your scheduled downgrade?"
                        : "Switch to $" +
                            p.cents / 100 +
                            "/month " +
                            (p.seats > account.paidSeats
                              ? "now and pay the prorated difference?"
                              : "at renewal?"),
                    )
                  )
                    return;
                  void request(change ? "change" : "checkout", p.seats);
                }}
              >
                {label}
              </button>
            </section>
          );
        })}
      </div>
      {!!account?.games.length && (
        <section>
          <h2 className="mb-4 text-xl font-bold">PlayBound Exclusives</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {account.games.map((g) => (
              <Link
                key={g.slug}
                href={"/games/" + g.slug}
                className="rounded-xl border border-border p-4 hover:border-primary"
              >
                <strong>{g.title}</strong>
                <span className="block text-sm text-muted-foreground">
                  {g.owned
                    ? "Owned"
                    : g.included
                      ? "Included in your library"
                      : "Included with Multi Pass"}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

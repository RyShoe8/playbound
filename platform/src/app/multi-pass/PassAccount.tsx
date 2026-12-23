"use client";
import { MultiPassMark } from "@/components/MultiPassBadge";
import type { Account, Pass } from "./usePass";

const day = (value?: string) => new Date(value!).toLocaleDateString();
function renewal(account: Account) {
  if (account.pendingUpgrade)
    return "Your upgrade is awaiting payment. Your current slots are still available. Open Billing & invoices to finish payment.";
  if (account.status === "past_due" && account.graceUntil && new Date(account.graceUntil) > new Date())
    return "Your renewal payment failed. Update your payment method by " + new Date(account.graceUntil).toLocaleString() + " to keep your benefits.";
  if (account.status !== "active") return "Check Billing & invoices to resolve your payment, then refresh your status.";
  if (account.cancelAtEnd) return "Your paid plan ends on " + day(account.periodEnd) + ".";
  if (account.nextSeats) return "Your plan changes to " + account.nextSeats + " guaranteed slots on " + day(account.periodEnd) + ".";
  return "Your plan renews on " + day(account.periodEnd) + ".";
}

/** The membership someone already has: status, billing and renewal. */
export function PassAccount({ account, notice, pending, request }: Pass) {
  const member = account && (account.subscribed || account.active);
  if (!member && !notice) return null;
  return (
    <div className="mp-member">
      {notice && (
        <p className="hf-error" role="alert">
          {notice}{" "}
          <button className="underline" onClick={() => request()}>Refresh</button>
        </p>
      )}
      {member && (
        <section className="hf-box" aria-label="Your membership">
          <div className="hf-box-title">
            <MultiPassMark size={34} />
            <h2>{account.active ? "Your pass · " + account.additionalPartySlots + " guaranteed slots" : "Payment required"}</h2>
          </div>
          {account.grantUntil && <p>Complimentary access through {day(account.grantUntil)}</p>}
          {account.subscribed && (
            <>
              <p role="status">{renewal(account)}</p>
              <div className="hf-quick">
                <button disabled={pending} className="hf-second" onClick={() => request("portal")}>Billing &amp; invoices</button>
                <button disabled={pending} className="hf-second" onClick={() => request("sync")}>Refresh status</button>
                <button
                  disabled={pending}
                  className="hf-second"
                  onClick={() => {
                    if (account.cancelAtEnd || confirm("End your membership after the current billing period?"))
                      void request(account.cancelAtEnd ? "reactivate" : "cancel");
                  }}
                >
                  {account.cancelAtEnd ? "Resume renewal" : "Cancel renewal"}
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

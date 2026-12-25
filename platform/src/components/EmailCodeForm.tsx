"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { RecaptchaBlockedNote } from "@/components/RecaptchaBlockedNote";
import { getRecaptchaToken, recaptchaConfigured } from "@/lib/recaptchaClient";
import { useTelemetry } from "@/lib/telemetry";

const FIELD = "mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40";

/** Sign in with a code sent to the account's email. Works for Google accounts, which have no password. */
export function EmailCodeForm({ callbackUrl, initialEmail = "" }: { callbackUrl: string; initialEmail?: string }) {
  const router = useRouter();
  const { track } = useTelemetry();
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [captchaBlocked, setCaptchaBlocked] = useState(false);

  async function send() {
    const recaptchaToken = (await getRecaptchaToken("login")) ?? undefined;
    if (!recaptchaToken && recaptchaConfigured()) setCaptchaBlocked(true);
    const res = await fetch("/api/auth/sign-in-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, recaptchaToken }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || "We couldn't send a code. Try again in a moment.");
    setSentTo(email.trim());
  }

  async function check() {
    const res = await signIn("email-code", { email: sentTo, code, redirect: false });
    if (res?.error) throw new Error(res.error);
    void track("login", { method: "email_code" });
    router.push(callbackUrl);
    router.refresh();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await (sentTo ? check() : send());
    } catch (err) {
      setError(err instanceof TypeError ? "Couldn't reach PlayBound. Check your connection and try again." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-left">
      {sentTo ? (
        <div>
          <p className="mb-3 text-sm text-muted-foreground" role="status">
            If <span className="font-semibold text-foreground">{sentTo}</span> has a PlayBound account, a 6-digit code is on its way.
          </p>
          <label className="text-xs font-semibold text-muted-foreground" htmlFor="sign-in-code">Code</label>
          <input
            id="sign-in-code"
            key="code"
            autoFocus
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\s*(\d\s*){6}"
            title="The 6 digits from the email"
            maxLength={12}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={FIELD + " text-center text-lg font-bold tracking-[0.3em]"}
          />
        </div>
      ) : (
        <div>
          <label className="text-xs font-semibold text-muted-foreground" htmlFor="sign-in-code-email">Email</label>
          <input
            id="sign-in-code-email"
            key="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={FIELD}
          />
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <RecaptchaBlockedNote blocked={captchaBlocked} />
      <button
        type="submit"
        disabled={busy}
        className="h-10 w-full rounded-full bg-primary text-sm font-bold text-primary-foreground transition-all hover:brightness-110 disabled:opacity-60"
      >
        {sentTo ? (busy ? "Signing in…" : "Sign In") : busy ? "Sending…" : "Email me a code"}
      </button>
      {sentTo && (
        <button
          type="button"
          onClick={() => { setSentTo(""); setCode(""); setError(""); }}
          className="w-full text-center text-xs font-semibold text-primary hover:underline"
        >
          Use another email or send a new code
        </button>
      )}
    </form>
  );
}

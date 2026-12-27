"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Mail, UserPlus } from "@/components/icons";
import { AuthDivider, GoogleSignInButton } from "@/components/GoogleSignInButton";
import { EmailCodeForm } from "@/components/EmailCodeForm";
import { RecaptchaNotice } from "@/components/RecaptchaNotice";
import { RecaptchaBlockedNote } from "@/components/RecaptchaBlockedNote";
import { getRecaptchaToken, recaptchaConfigured } from "@/lib/recaptchaClient";
import { useTelemetry } from "@/lib/telemetry";
import { storeInviteTokenFromSearch } from "@/components/friends/FriendInviteClaim";
import { Checkbox } from "@/components/ui/Checkbox";

/** Where the launcher's account window listens for the link handoff. */
const LAUNCHER_HANDOFF = "/launcher/auth?from=app";
const subscribeSearch = () => () => {};
const browserSearch = () => window.location.search;
const serverSearch = () => "";

export default function SignupPage() {
  const { track } = useTelemetry();
  const [username, setUsername] = useState("");
  const search = useSyncExternalStore(subscribeSearch, browserSearch, serverSearch);
  const params = new URLSearchParams(search);
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? params.get("email") ?? "";
  const [password, setPassword] = useState("");
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [captchaBlocked, setCaptchaBlocked] = useState(false);
  const fromInvite = Boolean(params.get("invite"));
  /*
   * Which CTA sent them here, so the page can acknowledge it.
   *
   * The friends screen and the launcher pitch parties and online servers to
   * signed-out visitors; landing on a generic "Free forever" headline after
   * clicking "Create a party" loses the thread.
   */
  const fromCta = params.get("from") || "";
  const requestedNext = params.get("next") || "";
  const partyNext = /^\/party\/[0-9a-f]{24}$/i.test(requestedNext) || /^\/friends\?game=[a-z0-9-]+$/i.test(requestedNext)
    // A game's sign-in code page (/link?code=ABCD-EFGH), so a new account
    // comes back to approve the code the game is showing.
    || /^\/link(\?code=[A-Z0-9-]{8,12})?$/i.test(requestedNext)
    || /^\/events\/create(\?game=[a-z0-9-]+)?$/i.test(requestedNext)
    ? requestedNext
    : null;
  /*
   * Signup opened inside the launcher's account window.
   *
   * That window watches for the handoff deep link, so every exit from this
   * page has to end at /launcher/auth rather than the site's usual /profile —
   * otherwise the account gets created and the app never links to it.
   */
  const fromLauncher = params.get("launcher") === "1";
  const loginHref = fromLauncher
    ? `/login?callbackUrl=${encodeURIComponent(LAUNCHER_HANDOFF)}`
    : partyNext
      ? `/login?callbackUrl=${encodeURIComponent(partyNext)}`
      : "/login";

  useEffect(() => {
    storeInviteTokenFromSearch(search);
  }, [search]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    try {
      const recaptchaToken = await getRecaptchaToken("signup");
      if (!recaptchaToken && recaptchaConfigured()) setCaptchaBlocked(true);
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username,
          email,
          password,
          newsletterOptIn,
          recaptchaToken: recaptchaToken ?? undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        void track("signup", { method: "credentials" });
        if (newsletterOptIn) {
          void track("newsletter_signup", { source: "signup" });
        }
        setState("done");
      } else {
        setState("error");
        setMessage(data?.error ?? "Something went wrong — try again.");
      }
    } catch {
      setState("error");
      setMessage("Couldn't reach the server — try again in a moment.");
    }
  }

  if (state === "done" && fromLauncher) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center gap-4 px-4 text-center">
        <Mail className="mx-auto size-10 text-play" />
        <h1 className="text-2xl font-extrabold">Confirm your email</h1>
        <p className="text-sm text-muted-foreground">Get a code by email to finish here and sign in.</p>
        <EmailCodeForm callbackUrl={LAUNCHER_HANDOFF} initialEmail={email} />
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <Mail className="size-10 text-play" />
        <h1 className="text-2xl font-extrabold">Check your inbox</h1>
        <p className="text-sm text-muted-foreground">
          We sent a verification link to <span className="font-semibold text-foreground">{email}</span>.
          Click it to activate your account, then sign in.
        </p>
        <Link
          href={loginHref}
          className="text-sm font-semibold text-primary hover:underline"
        >
          Go to sign in →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <UserPlus className="mx-auto size-8 text-primary" />
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Create your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {fromInvite
            ? "Finish signing up to connect with your friend on PlayBound."
            : fromCta === "party" && !fromLauncher
              ? "Accounts are free. You need one to start a party and play with friends."
              : "Your account is free. Discover games and connect with friends."}
        </p>
      </div>

      {/* Google signups skip email verification entirely — Google has already
          verified the address — and pick a username on /welcome. */}
      <GoogleSignInButton
        callbackUrl={
          fromLauncher
            ? `/welcome?next=${encodeURIComponent(LAUNCHER_HANDOFF)}`
            : partyNext
              ? `/welcome?next=${encodeURIComponent(partyNext)}`
              : "/welcome"
        }
        label={fromLauncher ? "Google (opens your browser)" : "Sign up with Google"}
      />
      <AuthDivider />

      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Username</label>
          <input
            required
            minLength={3}
            maxLength={20}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmailOverride(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-input bg-secondary/50 px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/40"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">At least 8 characters.</p>
        </div>
        <div className="rounded-lg border border-border bg-secondary/30 p-3">
          <Checkbox
            checked={newsletterOptIn}
            onCheckedChange={setNewsletterOptIn}
            label={<span className="font-semibold">Email me the PlayBound Weekly newsletter</span>}
            description={
              <span>
                One email Wednesdays with what&apos;s worth playing. Unsubscribe any time. See our{" "}
                <Link href="/privacy" className="underline hover:text-foreground">
                  privacy policy
                </Link>
                .
              </span>
            }
          />
        </div>
        {state === "error" && <p className="text-xs text-destructive">{message}</p>}
        <RecaptchaBlockedNote blocked={captchaBlocked} />
        <button
          type="submit"
          disabled={state === "busy"}
          className="h-10 w-full rounded-full bg-primary text-sm font-bold text-primary-foreground transition-all hover:brightness-110 disabled:opacity-60"
        >
          {state === "busy" ? "Creating account…" : "Sign Up"}
        </button>
      </form>

      <RecaptchaNotice className="mt-4 text-center" />

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

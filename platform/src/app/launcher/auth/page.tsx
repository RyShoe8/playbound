import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getServerSession } from "next-auth/next";
import { KeyRound, LogIn } from "@/components/icons";
import { authOptions } from "@/lib/auth";
import { GoogleBrowserSignIn } from "@/components/GoogleBrowserSignIn";
import { LauncherAuthHandoff } from "@/components/LauncherAuthHandoff";

export const metadata: Metadata = {
  title: "Connect Launcher",
  // Personal / auth route — must never be indexed.
  robots: { index: false, follow: false },
};

export default async function LauncherAuthPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; provider?: string }>;
}) {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const sp = await searchParams;
  const fromApp = sp.from === "app";
  const session = await getServerSession(authOptions);
  const callbackPath = fromApp ? "/launcher/auth?from=app" : "/launcher/auth";

  // Only the launcher sends this, after someone picked Google in its own window.
  if (!session?.user && fromApp && sp.provider === "google") return <GoogleBrowserSignIn callbackUrl={callbackPath} />;

  if (!session?.user) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <KeyRound className="size-10 text-primary" />
        <h1 className="text-2xl font-extrabold">
          {fromApp ? "Sign in to PlayBound" : "Sign in to connect the launcher"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {fromApp
            ? "Sign in once here and the app stays signed in — parties, hosted online servers, friends and library sync all unlock. It's free."
            : "Installs work without an account, but parties, hosted online servers, friends and library sync all need one. It's free."}
        </p>
        <Link
          href={`/login?callbackUrl=${encodeURIComponent(callbackPath)}`}
          className="mt-2 flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
        >
          <LogIn className="size-4" /> Sign In
        </Link>
        {/* launcher=1 sends a new account back through the handoff, so the app
            links to it; without it the account was made and the app never knew. */}
        <Link
          href={fromApp ? "/signup?from=party&launcher=1" : "/signup?from=party"}
          className="text-sm font-semibold text-primary hover:underline"
        >
          Create a free account
        </Link>
        <Link href="/forgot-password" className="text-sm text-muted-foreground hover:text-primary hover:underline">
          Forgot password?
        </Link>
      </div>
    );
  }

  return <LauncherAuthHandoff username={session.user.username} autoConnect={fromApp} />;
}

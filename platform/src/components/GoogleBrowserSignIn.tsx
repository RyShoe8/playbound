"use client";

import { useEffect, useRef } from "react";
import { signIn } from "next-auth/react";

/** Goes straight to Google. The launcher opens this in the browser, because Google refuses to run inside an app. */
export function GoogleBrowserSignIn({ callbackUrl }: { callbackUrl: string }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void signIn("google", { callbackUrl });
  }, [callbackUrl]);
  return (
    <p className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center px-4 text-center text-sm text-muted-foreground" role="status">
      Opening Google…
    </p>
  );
}

"use client";

import { useState } from "react";

export function RubylightGuest() {
  const [error, setError] = useState("");
  const [address, setAddress] = useState<URL | null>(null);
  return (
    <main className="mx-auto max-w-xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">Join a Rubylight stream</h1>
      <p>Ask the host for a private guest invitation. A PlayBound phone controller code only connects input.</p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem("invite") as HTMLInputElement;
          try {
            const url = new URL(field.value.trim());
            if (
              url.protocol !== "https:" ||
              url.username ||
              url.password ||
              url.search ||
              !/^\/guest\/?$/.test(url.pathname) ||
              !/^#[0-9a-f]{32}$/i.test(url.hash)
            )
              throw Error();
            field.value = "";
            setAddress(url);
            setError("");
          } catch {
            setError("Paste the complete secure guest link, including its invitation code.");
          }
        }}
      >
        <label className="block">
          Private guest link
          <input
            id="invite"
            type="password"
            autoComplete="off"
            required
            className="mt-2 w-full rounded-lg border border-border bg-background p-3"
            onChange={() => setAddress(null)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {address ? (
          <button
            type="button"
            className="inline-block rounded-lg bg-primary px-4 py-2 text-primary-foreground"
            onClick={() => {
              window.open(address.href, "_blank", "noopener,noreferrer");
              setAddress(null);
            }}
          >
            Connect to {address.host}
          </button>
        ) : (
          <button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">Check invitation</button>
        )}
      </form>
      <p className="text-sm text-muted-foreground">
        Join only a computer you trust. Rubylight connects directly to the gaming PC. If your device is already
        paired, you can also select the running game in Nightjar and choose Join.
      </p>
      <a
        className="underline"
        href="https://rubylight.de/docs/browser-guests/"
        target="_blank"
        rel="noopener noreferrer"
      >
        Host and guest setup
      </a>
    </main>
  );
}

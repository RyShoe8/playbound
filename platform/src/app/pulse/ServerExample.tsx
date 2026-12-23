"use client";

import Image from "next/image";
import { useState } from "react";
import { Activity } from "@/components/icons";

// Fixed examples for the website only. No device readings or game connections.
const examples = [
  {
    label: "Solo",
    metric: "Your ping",
    times: { Virginia: 26, Chicago: 49 },
    choice: "Virginia",
    result: "Virginia responds faster",
    reason: "Both rooms have players and space for you. A round trip from your PC to Virginia takes 23 milliseconds less.",
  },
  {
    label: "Party of 3",
    metric: "Highest ping in the party",
    times: { Virginia: 148, Chicago: 65 },
    choice: "Chicago",
    result: "Chicago suits the party",
    reason: "Virginia is fastest for you, but one friend gets 148 ms. In Chicago, the three of you get 49, 55 and 65 ms.",
  },
  {
    label: "Invite",
    metric: "Your ping",
    times: { Virginia: 26, Chicago: 49 },
    choice: "Chicago",
    result: "The invite picks Chicago",
    reason: "Your friend invited you to Chicago. Even though Virginia responds faster, the invite decides where you play.",
  },
] as const;

export function ServerExample() {
  const [example, setExample] = useState<(typeof examples)[number]>(examples[0]);

  return (
    <section aria-labelledby="server-example" className="min-w-0 rounded-2xl border border-white/10 bg-background/90 p-4 shadow-xl sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Illustrative data</p>
          <h2 id="server-example" className="mt-1 text-xl font-bold tracking-tight">Which server fits?</h2>
        </div>
        <div className="hidden -space-x-2 min-[380px]:flex">
          {["astronaut", "fox", "frog"].map((avatar, index) => (
            <Image key={avatar} src={`/avatars/${avatar}.svg`} alt="" width={40} height={40}
              className={`size-9 rounded-full border-2 border-background motion-safe:transition-opacity ${index > 0 && example.label === "Solo" ? "opacity-40" : ""}`} />
          ))}
        </div>
      </div>
      <div role="group" aria-label="Compare ways to join" className="mt-5 grid grid-cols-[1fr_1.3fr_1fr] gap-1 rounded-xl bg-secondary p-1">
        {examples.map((item) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={item === example}
            onClick={() => setExample(item)}
            className="min-h-11 cursor-pointer rounded-lg text-sm font-bold text-muted-foreground hover:bg-background/50 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {item.label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <p className="mt-5 text-xs text-muted-foreground">{example.metric} · Lower is better</p>
        {Object.entries(example.times).map(([city, ms]) => (
          <div key={city} className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-2 text-sm font-bold sm:gap-3">
            <span className="w-14">{city}</span>
            <div aria-hidden className="h-2.5 rounded-full bg-secondary">
              <div
                className={`h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-300 ${city === example.choice ? "bg-primary" : "bg-muted-foreground"}`}
                style={{ width: `${(ms / 160) * 100}%` }}
              />
            </div>
            <span className="w-14 text-right tabular-nums">{ms} ms</span>
          </div>
        ))}
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="flex items-center gap-2 font-bold text-primary">
            <Activity className="size-5 shrink-0" /> {example.result}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-foreground/80 sm:min-h-[4.875em]">{example.reason}</p>
        </div>
      </div>
    </section>
  );
}

import Link from "next/link";
import { Users } from "lucide-react";
import { codeRegistries } from "@/lib/integrations/registries";
import { playTogetherItems } from "@/lib/integrations/playTogether";

/** What PlayBound offers for playing this game together, with one way in. */
export function PlayTogetherPanel({ slug, title, maxPlayers }: { slug: string; title: string; maxPlayers?: number | null }) {
  const items = playTogetherItems(slug, codeRegistries, { maxPlayers });
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Users className="size-5 text-primary" /> Play {title} together
        </h2>
        <Link href={`/multiplayer?game=${encodeURIComponent(slug)}`} prefetch={false} className="text-sm font-semibold text-primary hover:underline">
          Find a game or start one
        </Link>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className="rounded-xl border border-border/70 bg-background/40 p-4">
            <p className="font-semibold">{item.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

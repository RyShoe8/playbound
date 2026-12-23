import { Download, Music, PlayCircle, Radio, ShoppingCart } from "@/components/icons";
import type { GameSoundtrack as Soundtrack, SoundtrackLinkKind } from "@/lib/data/types";

const KIND_META: Record<SoundtrackLinkKind, { label: string; Icon: typeof Music }> = {
  free: { label: "Free download", Icon: Download },
  paid: { label: "Buy", Icon: ShoppingCart },
  stream: { label: "Stream", Icon: Radio },
  video: { label: "Watch", Icon: PlayCircle },
};

const KIND_ORDER: SoundtrackLinkKind[] = ["free", "paid", "stream", "video"];

/** Composer credit, whether the music comes with the game, and official places to hear it. */
export function GameSoundtrack({ title, soundtrack }: { title: string; soundtrack?: Soundtrack | null }) {
  if (!soundtrack) return null;
  const links = [...(soundtrack.links ?? [])].sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
  );
  const included = soundtrack.includedWithGame;

  return (
    <section id="soundtrack" className="scroll-mt-24 rounded-xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Music className="h-5 w-5 text-primary" aria-hidden />
        Soundtrack
      </h2>
      {soundtrack.composers.length > 0 && (
        <p className="mt-2 text-sm">
          <span className="text-muted-foreground">Music by </span>
          <span className="font-semibold">{soundtrack.composers.join(", ")}</span>
        </p>
      )}
      {soundtrack.summary && (
        <p className="mt-2 leading-relaxed text-muted-foreground">{soundtrack.summary}</p>
      )}
      {(included !== null && included !== undefined) || soundtrack.includedNote ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {included === true && (
            <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
              Included with the game
            </span>
          )}
          {included === false && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
              Available separately
            </span>
          )}
          {soundtrack.includedNote && <span className="text-muted-foreground">{soundtrack.includedNote}</span>}
        </p>
      ) : null}
      {links.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {links.map((link) => {
            const { label, Icon } = KIND_META[link.kind] ?? KIND_META.stream;
            return (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} ${title} soundtrack on ${link.label}`}
                  className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm transition-colors hover:border-primary/50 hover:bg-primary/5"
                >
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{link.label}</span>
                    <span className="block text-xs text-muted-foreground">{label}</span>
                  </span>
                  {link.price && (
                    <span className="shrink-0 text-xs font-semibold text-muted-foreground">{link.price}</span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
